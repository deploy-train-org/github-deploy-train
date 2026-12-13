#!/usr/bin/env bash

# Several labeled PRs board one train. Checks the train branch, its PR, its body and its merge commits.
# The PRs are labeled together so that a single depart run picks them all up.
# Checks that the train carries exactly these PRs, that each PR is marked as boarded and that everything ends merged.
# Usage: scripts/scenario-deploy-train.sh [quantity]

source "$(dirname "$0")/lib.sh"

quantity="${1:-3}"

if ! [[ "$quantity" =~ ^[2-9]$|^10$ ]]
then
    echo "Quantity must be an integer from 2 to $maxPullRequests."
    exit 1
fi

prepareWorktree

numbers=()

for _ in $(seq 1 "$quantity")
do
    randomId=$(newRandomId)
    numbers+=("$(createPullRequest "changes/train-$randomId.md" "Train PR $randomId")")
done

waitUntilMergeable "${numbers[@]}"
stopIfFailed

since=$(sinceNow)

labelPullRequests "${numbers[@]}"

expect "a train lists every PR" 300 trainBranchListing "${numbers[@]}"
stopIfFailed

trainBranch=$(trainBranchListing "${numbers[@]}")
trainNumber=$(trainPullRequestNumber "$trainBranch")

expect "train carries exactly $quantity PRs and no stranger" 60 trainHasSize "$trainBranch" "$quantity"
expectOutput "exactly one train lists these PRs" 0 1 countTrainsListingAny "${numbers[@]}"
expectOutput "train PR is titled '$trainTitle - $quantity PR(s)'" 60 "$trainTitle - $quantity PR(s)" pullRequestField "$trainNumber" title
expectOutput "train PR targets $baseBranch" 60 "$baseBranch" pullRequestField "$trainNumber" baseRefName
expect "train PR has auto merge enabled" 120 hasAutoMerge "$trainNumber"
expect "train has one merge commit per PR ($quantity)" 60 hasMergeCommits "$trainBranch" "$quantity"

for number in "${numbers[@]}"
do
    expect "train PR lists #$number" 60 trainListsPullRequest "$trainBranch" "$number"
    expect "PR #$number is marked as on a train" 60 hasLabel "$number" "$boardedLabel"
done

expect "depart runs of every PR completed" 600 deployTrainRunsCompleted "$since" "${numbers[@]}"
expectNot "no depart run failed" anyDeployTrainRunFailed "$since" "${numbers[@]}"
expectOutput "train PR is merged" 1800 MERGED pullRequestState "$trainNumber"

for number in "${numbers[@]}"
do
    expectOutput "PR #$number is merged" 300 MERGED pullRequestState "$number"
done

finish
