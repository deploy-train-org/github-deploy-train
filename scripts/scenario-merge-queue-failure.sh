#!/usr/bin/env bash

# Several PRs board a train and PR A makes the deploy of any merge group that carries it fail, which happens inside the merge queue.
# The test of PR A fails only on a merge group and only for a while, so validate passes on PR A, on the train PR and on the others.
# Decouple must catch the failed merge group, close the train, delete its branch and board the PRs on smaller trains.
# PR A never passes the deploy, so it must stay open and never reach the base branch. Every other PR must merge.
# With more PRs than a train carries, the failed train is the first one and the extra PRs board a later train.
# Usage: scripts/scenario-merge-queue-failure.sh [quantity]

source "$(dirname "$0")/lib.sh"

quantity="${1:-4}"

if ! [[ "$quantity" =~ ^[0-9]+$ ]] || (( quantity < 3 ))
then
    echo "Quantity must be an integer of at least 3."
    exit 1
fi

failedTrainSize=$maxPullRequests

if (( quantity < maxPullRequests ))
then
    failedTrainSize=$quantity
fi

isMergedOnDecoupledTrain()
{
    titleIsDecoupled "$(mergedTrainNumberListing "$1")"
}

prepareWorktree

randomId=$(newRandomId)

armedSeconds=3600
armedUntil=$(( ($(date +%s) + armedSeconds) * 1000 ))

testContent="it('fails the deploy of a merge group while armed', () => {
    const isMergeGroup = process.env.GITHUB_EVENT_NAME === 'merge_group';
    const isArmed = Date.now() < $armedUntil;

    expect(isMergeGroup && isArmed).toBe(false);
});"

poisoned=$(createPullRequest ".github/actions/deploy-train/tests/poison-$randomId.test.mjs" "$testContent")

others=()

for position in $(seq 2 "$quantity")
do
    others+=("$(createPullRequest "changes/queue-$position-$randomId.md" "Plain PR $position $randomId")")
done

numbers=("$poisoned" "${others[@]}")

waitUntilMergeable "${numbers[@]}"
stopIfFailed

labelPullRequests "${numbers[@]}"

expect "a train lists the poisoned PR" 300 trainBranchListing "$poisoned"
stopIfFailed

failedTrainBranch=$(trainBranchListing "$poisoned")
failedTrainNumber=$(trainPullRequestNumber "$failedTrainBranch")

expect "failed train carried $failedTrainSize PRs" 0 trainHasSize "$failedTrainBranch" "$failedTrainSize"
expectOutput "failed train PR $failedTrainNumber is closed, not merged" 2400 CLOSED pullRequestState "$failedTrainNumber"
expect "failed train branch $failedTrainBranch is deleted" 300 isBranchGone "$failedTrainBranch"

for number in "${others[@]}"
do
    expectOutput "PR #$number is merged" 2400 MERGED pullRequestState "$number"
done

expect "PR #${others[0]} merged on a decoupled train titled with its position" 0 isMergedOnDecoupledTrain "${others[0]}"
expectOutput "PR #$poisoned stays open, since its deploy never passes" 0 OPEN pullRequestState "$poisoned"
expectNot "no merged train lists PR #$poisoned" trainBranchListingInState MERGED "$poisoned"

finish
