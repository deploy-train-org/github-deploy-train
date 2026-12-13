#!/usr/bin/env bash

# More PRs are labeled together than a train can carry, so the extra PRs must wait for a later train.
# Checks that no train carries more than the maximum and that every PR still boards and merges, so none starves.
# Usage: scripts/scenario-overflow.sh [quantity]

source "$(dirname "$0")/lib.sh"

quantity="${1:-$(( maxPullRequests + 2 ))}"

if ! [[ "$quantity" =~ ^[0-9]+$ ]] || (( quantity <= maxPullRequests ))
then
    echo "Quantity must be an integer above the maximum of $maxPullRequests PRs per train."
    exit 1
fi

prepareWorktree

numbers=()

for _ in $(seq 1 "$quantity")
do
    randomId=$(newRandomId)
    numbers+=("$(createPullRequest "changes/overflow-$randomId.md" "Overflow PR $randomId")")
done

waitUntilMergeable "${numbers[@]}"
stopIfFailed

since=$(sinceNow)

labelPullRequests "${numbers[@]}"

for number in "${numbers[@]}"
do
    expect "PR #$number boarded" 900 isBoarded "$number"
done

expect "depart runs of every PR completed" 900 deployTrainRunsCompleted "$since" "${numbers[@]}"
expectNot "no depart run failed" anyDeployTrainRunFailed "$since" "${numbers[@]}"
expectOutput "no train carries more than $maxPullRequests PRs" 0 0 oversizedTrainCount "$maxPullRequests" "${numbers[@]}"

for number in "${numbers[@]}"
do
    expectOutput "PR #$number is merged" 3600 MERGED pullRequestState "$number"
done

finish
