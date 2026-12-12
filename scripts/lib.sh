#!/usr/bin/env bash

# Shared helpers for the deploy train scenarios.
# The scenarios create real branches and pull requests, so run them only against a test repository.

set -euo pipefail

remote="origin"
baseBranch="main"
label="Ready To Deploy Train"
departWorkflow="main-depart-deploy-train.yml"
trainPrefix="deploy-train-to-$baseBranch/"
pollSeconds=10
failureCount=0
repoRoot=$(git rev-parse --show-toplevel)
tempDir=""
worktreeDir=""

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

    if [[ -n "$tempDir" ]]
    then
        rm -rf "$tempDir"
    fi
}

prepareWorktree()
{
    tempDir=$(mktemp -d)
    worktreeDir="$tempDir/worktree"

    trap cleanup EXIT

    git fetch --quiet "$remote" "$baseBranch"
    git worktree add --quiet --detach "$worktreeDir" "$remote/$baseBranch"
}

# Prints a short random identifier, to keep the test files and branches unique.
newRandomId()
{
    openssl rand -hex 4
}

# Creates a branch from the base branch with one file, opens a PR and prints its number.
createPullRequest()
{
    local filePath="$1"
    local fileContent="$2"
    local randomId
    local branch
    local url

    randomId=$(newRandomId)
    branch="test/deploy-train-$randomId"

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
        --title "test: deploy train $randomId" \
        --body "Automated PR for testing the deploy train workflow.")

    echo "${url##*/}"
}

labelPullRequest()
{
    log "Labeling PR #$1"

    gh pr edit "$1" --add-label "$label" > /dev/null
}

# Prints the branch of the newest train whose PR body lists every given PR number, and fails when there is none.
trainBranchListing()
{
    local branch
    local body
    local number
    local listsAll

    while IFS=$'\t' read -r branch body
    do
        listsAll=true

        for number in "$@"
        do
            if [[ "$body" != *"#$number "* ]]
            then
                listsAll=false
            fi
        done

        if [[ "$listsAll" == true ]]
        then
            echo "$branch"
            return 0
        fi
    done < <(gh pr list --state all --limit 100 --json headRefName,body \
        --jq ".[] | select(.headRefName | startswith(\"$trainPrefix\")) | [.headRefName, (.body | split(\"\\n\") | join(\" \"))] | @tsv")

    return 1
}

# Succeeds when auto merge is enabled on the PR, or when it already merged the PR and the request is gone.
hasAutoMerge()
{
    [[ "$(gh pr view "$1" --json autoMergeRequest,state --jq '(.autoMergeRequest != null) or (.state == "MERGED")')" == "true" ]]
}

isPullRequestState()
{
    [[ "$(gh pr view "$1" --json state --jq '.state')" == "$2" ]]
}

remoteBranchExists()
{
    git ls-remote --exit-code --heads "$remote" "$1" > /dev/null
}

# Succeeds when GitHub has finished computing that the PR can be merged.
isMergeable()
{
    [[ "$(gh pr view "$1" --json mergeable --jq '.mergeable')" == "MERGEABLE" ]]
}

# Prints the result of a jq expression over the depart runs of a PR created since the given time.
queryDepartRuns()
{
    local since="$1"
    local number="$2"
    local expression="$3"
    local head

    head=$(gh pr view "$number" --json headRefName --jq '.headRefName')

    gh run list \
        --workflow "$departWorkflow" \
        --branch "$head" \
        --event pull_request \
        --limit 30 \
        --json status,conclusion,createdAt \
        --jq "[.[] | select(.createdAt >= \"$since\")] | $expression"
}

# Succeeds when every given PR has depart runs since the time, and all of them have completed.
departRunsCompleted()
{
    local since="$1"
    local number

    shift

    for number in "$@"
    do
        if [[ "$(queryDepartRuns "$since" "$number" '(length > 0) and (map(.status == "completed") | all)')" != "true" ]]
        then
            return 1
        fi
    done
}

# Succeeds when a depart run of any given PR has failed since the time.
anyDepartRunFailed()
{
    local since="$1"
    local number

    shift

    for number in "$@"
    do
        if [[ "$(queryDepartRuns "$since" "$number" 'map(.conclusion == "failure") | any')" == "true" ]]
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

    trainNumber=$(gh pr list --head "$1" --state all --json number --jq '.[0].number')

    gh pr view "$trainNumber" --json body --jq '.body' | grep -q "#$2 "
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
