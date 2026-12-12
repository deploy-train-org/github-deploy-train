#!/usr/bin/env bash

# Four PRs board one train and PR A makes the deploy of any merge group that carries it fail, which happens inside the merge queue.
# The test of PR A fails only on a merge group and only for a while, so validate passes on PR A, on the train PR and on the others.
# Decouple must catch the failed merge group, close the train, delete its branch and board the PRs on smaller trains.
# PR A never passes the deploy, so it must stay open and never reach the base branch. Every other PR must merge.
# Usage: scripts/scenario-merge-queue-failure.sh

source "$(dirname "$0")/lib.sh"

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
secondPullRequest=$(createPullRequest "changes/queue-b-$randomId.md" "Plain PR B $randomId")
thirdPullRequest=$(createPullRequest "changes/queue-c-$randomId.md" "Plain PR C $randomId")
fourthPullRequest=$(createPullRequest "changes/queue-d-$randomId.md" "Plain PR D $randomId")

numbers=("$poisoned" "$secondPullRequest" "$thirdPullRequest" "$fourthPullRequest")

waitUntilMergeable "${numbers[@]}"
stopIfFailed

labelPullRequests "${numbers[@]}"

expect "a train lists the four PRs" 300 trainBranchListing "${numbers[@]}"
stopIfFailed

failedTrainBranch=$(trainBranchListing "${numbers[@]}")
failedTrainNumber=$(trainPullRequestNumber "$failedTrainBranch")

expect "failed train carried exactly the four PRs" 0 trainHasSize "$failedTrainBranch" 4
expectOutput "failed train PR $failedTrainNumber is closed, not merged" 2400 CLOSED pullRequestState "$failedTrainNumber"
expect "failed train branch $failedTrainBranch is deleted" 300 isBranchGone "$failedTrainBranch"

for number in "$secondPullRequest" "$thirdPullRequest" "$fourthPullRequest"
do
    expectOutput "PR #$number is merged" 2400 MERGED pullRequestState "$number"
done

expect "PR #$thirdPullRequest merged on a decoupled train titled with its position" 0 titleIsDecoupled "$(mergedTrainNumberListing "$thirdPullRequest")"
expectOutput "PR #$poisoned stays open, since its deploy never passes" 0 OPEN pullRequestState "$poisoned"
expectNot "no merged train lists PR #$poisoned" trainBranchListingInState MERGED "$poisoned"

finish
