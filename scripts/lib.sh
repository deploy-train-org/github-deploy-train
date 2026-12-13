#!/usr/bin/env bash

# Shared helpers for the deploy train scenarios.
# The scenarios create real branches and pull requests, so run them only against a test repository.
# Run one scenario at a time, since they share the label and the trains of the repository.
# Each scenario refuses to start while the repository has labeled PRs or open trains.
# When a scenario ends, it closes the PRs and the trains it left open and deletes its branches.

set -euo pipefail

remote="origin"
baseBranch="main"
label="Ready To Deploy Train"
boardedLabel="On Deploy Train"
trainTitle="Deploy Train To Main"
maxPullRequests=10
deployTrainWorkflow="main-deploy-train.yml"
trainPrefix="deploy-train-to-$baseBranch/"
pollSeconds=10
failureCount=0
repoRoot=$(git rev-parse --show-toplevel)
tempDir=""
worktreeDir=""
createdFile=""

log()
{
    echo "[$(date +%H:%M:%S)] $*" >&2
}

cleanup()
{
    cd "$repoRoot"

    if [[ -n "$worktreeDir" ]]
    then
        git worktree remove --force "$worktreeDir" 2>/dev/null || true
    fi

    closeScenarioPullRequests || true

    if [[ -n "$tempDir" ]]
    then
        rm -rf "$tempDir"
    fi
}

# Closes the PRs of the scenario and the open trains that carry them, then deletes their branches.
closeScenarioPullRequests()
{
    local number
    local branch
    local state
    local trainNumber
    local trainState
    local trainBranch
    local trainBody
    local numbers=()

    if [[ -z "$createdFile" || ! -f "$createdFile" ]]
    then
        return 0
    fi

    while read -r number branch
    do
        numbers+=("$number")
    done < "$createdFile"

    if (( ${#numbers[@]} == 0 ))
    then
        return 0
    fi

    while IFS=$'\t' read -r trainNumber trainState trainBranch trainBody
    do
        if [[ "$trainState" == "OPEN" ]] && bodyListsAny "$trainBody" "${numbers[@]}"
        then
            log "Closing train PR #$trainNumber"
            gh pr close "$trainNumber" > /dev/null 2>&1 || true
            git push --quiet "$remote" --delete "$trainBranch" > /dev/null 2>&1 || true
        fi
    done < <(listTrains)

    while read -r number branch
    do
        state=$(gh pr view "$number" --json state --jq '.state' 2>/dev/null || echo "UNKNOWN")

        if [[ "$state" == "OPEN" ]]
        then
            log "Closing PR #$number"
            gh pr close "$number" > /dev/null 2>&1 || true
        fi

        git push --quiet "$remote" --delete "$branch" > /dev/null 2>&1 || true
        git branch -D "$branch" > /dev/null 2>&1 || true
    done < "$createdFile"
}

# Stops the scenario when PRs are labeled or trains are open, since they would board with the PRs of the scenario.
requireQuietRepository()
{
    local busy

    busy=$(gh pr list --state open --base "$baseBranch" --limit 100 --json number,headRefName,labels \
        --jq "[.[] | select((.headRefName | startswith(\"$trainPrefix\")) or (.labels | map(.name) | any(. == \"$label\" or . == \"$boardedLabel\")))] | map(.number | tostring) | join(\" \")")

    if [[ -n "$busy" ]]
    then
        echo "The repository is not quiet. Open PRs with the deploy train labels or train branches: $busy" >&2
        exit 1
    fi
}

prepareWorktree()
{
    tempDir=$(mktemp -d)
    worktreeDir="$tempDir/worktree"
    createdFile="$tempDir/created"

    trap cleanup EXIT

    requireQuietRepository

    git fetch --quiet "$remote" "$baseBranch"
    git worktree add --quiet --detach "$worktreeDir" "$remote/$baseBranch"
}

# Prints a short random identifier, to keep the test files and branches unique.
newRandomId()
{
    openssl rand -hex 4
}

# Creates a branch from the base branch with one file, opens a PR and prints its number.
# Records the number and the branch, so that the cleanup can close them.
createPullRequest()
{
    local filePath="$1"
    local fileContent="$2"
    local randomId
    local branch
    local url
    local number

    randomId=$(newRandomId)
    branch="test/scenario-$randomId"

    log "Creating $branch with $filePath"

    git -C "$worktreeDir" fetch --quiet "$remote" "$baseBranch"
    git -C "$worktreeDir" switch --quiet -c "$branch" "$remote/$baseBranch"

    mkdir -p "$(dirname "$worktreeDir/$filePath")"
    printf '%s\n' "$fileContent" > "$worktreeDir/$filePath"

    git -C "$worktreeDir" add -- "$filePath"
    git -C "$worktreeDir" commit --quiet -m "test: add $filePath"
    git -C "$worktreeDir" push --quiet -u "$remote" "$branch"

    url=$(gh pr create \
        --base "$baseBranch" \
        --head "$branch" \
        --title "test: scenario $randomId" \
        --body "Automated PR created by a test scenario.")

    number="${url##*/}"

    echo "$number $branch" >> "$createdFile"

    echo "$number"
}

# Creates a branch from the base branch that removes the given files, opens a PR and prints its number.
# Records the number and the branch, so that the cleanup can close them.
createRemovalPullRequest()
{
    local randomId
    local branch
    local url
    local number

    randomId=$(newRandomId)
    branch="test/scenario-$randomId"

    log "Creating $branch removing $*"

    git -C "$worktreeDir" fetch --quiet "$remote" "$baseBranch"
    git -C "$worktreeDir" switch --quiet -c "$branch" "$remote/$baseBranch"
    git -C "$worktreeDir" rm --quiet -- "$@"
    git -C "$worktreeDir" commit --quiet -m "test: remove $*"
    git -C "$worktreeDir" push --quiet -u "$remote" "$branch"

    url=$(gh pr create \
        --base "$baseBranch" \
        --head "$branch" \
        --title "test: scenario $randomId" \
        --body "Automated PR created by a test scenario.")

    number="${url##*/}"

    echo "$number $branch" >> "$createdFile"

    echo "$number"
}

labelPullRequest()
{
    log "Labeling PR #$1"

    gh pr edit "$1" --add-label "$label" > /dev/null
}

# Labels the PRs at the same time, so that a single depart run picks them all up.
labelPullRequests()
{
    local number
    local processId
    local processIds=()

    for number in "$@"
    do
        labelPullRequest "$number" &
        processIds+=("$!")
    done

    for processId in "${processIds[@]}"
    do
        wait "$processId"
    done
}

# Prints one line per train PR, newest first, with its number, state, branch and body on a single line.
listTrains()
{
    gh pr list --state all --limit 100 --json number,state,headRefName,body \
        --jq ".[] | select(.headRefName | startswith(\"$trainPrefix\")) | [.number, .state, .headRefName, (.body | split(\"\\n\") | join(\" \"))] | @tsv"
}

# Succeeds when the body of a train PR lists the PR number, which follows a dash and ends at a space or at the end.
bodyListsOne()
{
    [[ "$1" =~ -\ \#$2([^0-9]|$) ]]
}

# Succeeds when the body of a train PR lists every given PR number.
bodyListsAll()
{
    local body="$1"
    local number

    shift

    for number in "$@"
    do
        if ! bodyListsOne "$body" "$number"
        then
            return 1
        fi
    done
}

# Succeeds when the body of a train PR lists at least one of the given PR numbers.
bodyListsAny()
{
    local body="$1"
    local number

    shift

    for number in "$@"
    do
        if bodyListsOne "$body" "$number"
        then
            return 0
        fi
    done

    return 1
}

# Prints how many PRs the body of a train PR lists.
bodySize()
{
    awk '{ print gsub(/- #[0-9]+/, "&") }' <<< "$1"
}

# Prints the branch of the newest train in the given state whose PR body lists every given PR number, and fails when there is none.
# A blank state matches any state.
trainBranchListingInState()
{
    local wantedState="$1"
    local number
    local state
    local branch
    local body

    shift

    while IFS=$'\t' read -r number state branch body
    do
        if [[ -n "$wantedState" && "$state" != "$wantedState" ]]
        then
            continue
        fi

        if bodyListsAll "$body" "$@"
        then
            echo "$branch"
            return 0
        fi
    done < <(listTrains)

    return 1
}

# Prints the branch of the newest train whose PR body lists every given PR number, and fails when there is none.
trainBranchListing()
{
    trainBranchListingInState "" "$@"
}

# Prints the branch of the newest train that lists the first PR and exactly one of the others, and fails when there is none.
trainBranchListingWithOne()
{
    local required="$1"
    local candidate

    shift

    for candidate in "$@"
    do
        if trainBranchListing "$required" "$candidate"
        then
            return 0
        fi
    done

    return 1
}

# Prints the first given PR that is merged, and fails when none is.
firstMerged()
{
    local number

    for number in "$@"
    do
        if [[ "$(pullRequestState "$number")" == "MERGED" ]]
        then
            echo "$number"
            return 0
        fi
    done

    return 1
}

# Prints the first given PR that is not merged, and fails when all are.
firstNotMerged()
{
    local number

    for number in "$@"
    do
        if [[ "$(pullRequestState "$number")" != "MERGED" ]]
        then
            echo "$number"
            return 0
        fi
    done

    return 1
}

# Prints how many of the given PRs are merged.
mergedCount()
{
    local count=0
    local number

    for number in "$@"
    do
        if [[ "$(pullRequestState "$number")" == "MERGED" ]]
        then
            count=$(( count + 1 ))
        fi
    done

    echo "$count"
}

# Prints how many trains list at least one of the given PR numbers.
countTrainsListingAny()
{
    local count=0
    local number
    local state
    local branch
    local body

    while IFS=$'\t' read -r number state branch body
    do
        if bodyListsAny "$body" "$@"
        then
            count=$(( count + 1 ))
        fi
    done < <(listTrains)

    echo "$count"
}

# Prints how many trains that list at least one of the given PR numbers carry more PRs than the limit.
oversizedTrainCount()
{
    local limit="$1"
    local count=0
    local number
    local state
    local branch
    local body

    shift

    while IFS=$'\t' read -r number state branch body
    do
        if bodyListsAny "$body" "$@" && (( $(bodySize "$body") > limit ))
        then
            count=$(( count + 1 ))
        fi
    done < <(listTrains)

    echo "$count"
}

# Prints the number of the PR of a train branch.
trainPullRequestNumber()
{
    gh pr list --head "$1" --state all --json number --jq '.[0].number'
}

# Prints how many PRs the train of the branch carries.
trainSize()
{
    local body

    body=$(gh pr list --head "$1" --state all --json body --jq '.[0].body | split("\n") | join(" ")')

    bodySize "$body"
}

# Succeeds when the train of the branch carries exactly the given number of PRs.
trainHasSize()
{
    [[ "$(trainSize "$1")" == "$2" ]]
}

# Prints a field of a PR, such as state, title or baseRefName.
pullRequestField()
{
    gh pr view "$1" --json "$2" --jq ".$2"
}

pullRequestState()
{
    pullRequestField "$1" state
}

# Succeeds when the title of the PR starts with the prefix and ends with the position of the train, such as - 1 of 2 - 3 PR(s).
titleIsDecoupled()
{
    [[ "$(pullRequestField "$1" title)" =~ ^Decoupled\ Deploy\ Train\ To\ [A-Za-z]+\ -\ [0-9]+\ of\ [0-9]+\ -\ [0-9]+\ PR\(s\)$ ]]
}

# Prints the number of the newest merged train that lists the given PR, and fails when there is none.
mergedTrainNumberListing()
{
    local branch

    branch=$(trainBranchListingInState MERGED "$@")

    trainPullRequestNumber "$branch"
}

# Succeeds when auto merge is enabled on the PR, or when it already merged the PR and the request is gone.
hasAutoMerge()
{
    [[ "$(gh pr view "$1" --json autoMergeRequest,state --jq '(.autoMergeRequest != null) or (.state == "MERGED")')" == "true" ]]
}

hasLabel()
{
    [[ "$(gh pr view "$1" --json labels --jq ".labels | map(.name) | any(. == \"$2\")")" == "true" ]]
}

lacksLabel()
{
    ! hasLabel "$@"
}

# Succeeds when the PR is on a train or has auto merge on its own.
isBoarded()
{
    hasLabel "$1" "$boardedLabel" || hasAutoMerge "$1"
}

# Prints the first given PR that is boarded, and fails when none is.
firstBoarded()
{
    local number

    for number in "$@"
    do
        if isBoarded "$number"
        then
            echo "$number"
            return 0
        fi
    done

    return 1
}

# Prints the first given PR that is not boarded, and fails when all are.
firstNotBoarded()
{
    local number

    for number in "$@"
    do
        if ! isBoarded "$number"
        then
            echo "$number"
            return 0
        fi
    done

    return 1
}

# Prints how many of the given PRs are boarded.
boardedCount()
{
    local count=0
    local number

    for number in "$@"
    do
        if isBoarded "$number"
        then
            count=$(( count + 1 ))
        fi
    done

    echo "$count"
}

remoteBranchExists()
{
    git ls-remote --exit-code --heads "$remote" "$1" > /dev/null
}

isBranchGone()
{
    ! remoteBranchExists "$1"
}

# Succeeds when GitHub has finished computing that the PR can be merged.
isMergeable()
{
    [[ "$(gh pr view "$1" --json mergeable --jq '.mergeable')" == "MERGEABLE" ]]
}

# Succeeds when GitHub has finished computing that the PR conflicts with the base branch.
isConflicting()
{
    [[ "$(gh pr view "$1" --json mergeable --jq '.mergeable')" == "CONFLICTING" ]]
}

# Prints the result of a jq expression over the depart runs of a PR created since the given time.
queryDeployTrainRuns()
{
    local since="$1"
    local number="$2"
    local expression="$3"
    local head

    head=$(gh pr view "$number" --json headRefName --jq '.headRefName')

    gh run list \
        --workflow "$deployTrainWorkflow" \
        --branch "$head" \
        --event pull_request \
        --limit 30 \
        --json status,conclusion,createdAt \
        --jq "[.[] | select(.createdAt >= \"$since\")] | $expression"
}

# Succeeds when every given PR has depart runs since the time, and all of them have completed.
deployTrainRunsCompleted()
{
    local since="$1"
    local number

    shift

    for number in "$@"
    do
        if [[ "$(queryDeployTrainRuns "$since" "$number" '(length > 0) and (map(.status == "completed") | all)')" != "true" ]]
        then
            return 1
        fi
    done
}

# Succeeds when a depart run of any given PR has failed since the time.
anyDeployTrainRunFailed()
{
    local since="$1"
    local number

    shift

    for number in "$@"
    do
        if [[ "$(queryDeployTrainRuns "$since" "$number" 'map(.conclusion == "failure") | any')" == "true" ]]
        then
            return 0
        fi
    done

    return 1
}

# Succeeds when the train PR of the branch lists the given PR number in its body.
trainListsPullRequest()
{
    local trainNumber
    local body

    trainNumber=$(trainPullRequestNumber "$1")
    body=$(gh pr view "$trainNumber" --json body --jq '.body | split("\n") | join(" ")')

    bodyListsAll "$body" "$2"
}

# Succeeds when the branch has exactly the given number of merge commits beyond the base branch.
hasMergeCommits()
{
    local count

    count=$(gh api "repos/{owner}/{repo}/compare/$baseBranch...$1" --paginate \
        --jq '[.commits[] | select(.parents | length > 1)] | length' \
        | awk '{sum += $1} END {print sum + 0}')

    [[ "$count" -eq "$2" ]]
}

# Waits until the command succeeds and records the result.
# A timeout of zero checks only once.
expect()
{
    local description="$1"
    local timeout="$2"
    local elapsed=0

    shift 2

    log "Waiting up to ${timeout}s: $description"

    while ! "$@" > /dev/null 2>&1
    do
        if (( elapsed >= timeout ))
        then
            echo "FAIL: $description"
            failureCount=$(( failureCount + 1 ))
            return 0
        fi

        sleep "$pollSeconds"
        elapsed=$(( elapsed + pollSeconds ))
    done

    echo "PASS: $description"
}

# Waits until the command prints the expected output and records the result.
# A failure shows the last output, which tells what the state was instead of the expected one.
# A timeout of zero checks only once.
expectOutput()
{
    local description="$1"
    local timeout="$2"
    local expected="$3"
    local elapsed=0
    local actual

    shift 3

    log "Waiting up to ${timeout}s: $description"

    while true
    do
        actual=$("$@" 2>/dev/null || true)

        if [[ "$actual" == "$expected" ]]
        then
            echo "PASS: $description"
            return 0
        fi

        if (( elapsed >= timeout ))
        then
            echo "FAIL: $description (expected '$expected', got '$actual')"
            failureCount=$(( failureCount + 1 ))
            return 0
        fi

        sleep "$pollSeconds"
        elapsed=$(( elapsed + pollSeconds ))
    done
}

# Records a failure if the command succeeds right now.
expectNot()
{
    local description="$1"

    shift

    if "$@" > /dev/null 2>&1
    then
        echo "FAIL: $description"
        failureCount=$(( failureCount + 1 ))
        return 0
    fi

    echo "PASS: $description"
}

# Waits until every given PR is mergeable, which depart requires.
waitUntilMergeable()
{
    local number

    for number in "$@"
    do
        expect "PR #$number is mergeable" 180 isMergeable "$number"
    done
}

# Prints a timestamp a few seconds before now, to compare with the creation time of workflow runs.
# The margin covers the clock difference with GitHub and is shorter than the gap to the runs of earlier events.
sinceNow()
{
    date -u -v-5S +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d '5 seconds ago' +%Y-%m-%dT%H:%M:%SZ
}

# Ends the scenario when an expectation failed, for the steps that need the earlier ones to hold.
stopIfFailed()
{
    if (( failureCount > 0 ))
    then
        finish
    fi
}

finish()
{
    echo ""

    if (( failureCount > 0 ))
    then
        echo "$failureCount expectation(s) failed."
        exit 1
    fi

    echo "All expectations passed."
}
