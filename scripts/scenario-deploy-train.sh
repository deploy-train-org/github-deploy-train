#!/usr/bin/env bash

# Several labeled PRs board one train. Checks the train branch, its PR, its body and its merge commits.
# The PRs are labeled together so that a single depart run picks them all up.
# Usage: scripts/scenario-deploy-train.sh [quantity]

source "$(dirname "$0")/lib.sh"

quantity="${1:-3}"

if ! [[ "$quantity" =~ ^[2-9]$|^[1-9][0-9]+$ ]]
then
    echo "Quantity must be an integer of at least 2."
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

for number in "${numbers[@]}"
do
    labelPullRequest "$number"
done

trainBranch=$(trainBranchName "${numbers[@]}")

expect "train branch $trainBranch exists" 300 remoteBranchExists "$trainBranch"
expect "train PR has auto merge enabled" 120 hasAutoMerge "$(gh pr list --head "$trainBranch" --state all --json number --jq '.[0].number')"

for number in "${numbers[@]}"
do
    expect "train PR lists #$number" 60 trainListsPullRequest "$trainBranch" "$number"
done

expect "train has one merge commit per PR ($quantity)" 60 hasMergeCommits "$trainBranch" "$quantity"

finish
