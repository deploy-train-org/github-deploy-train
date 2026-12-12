#!/usr/bin/env bash

# Prints the commits a train branch has beyond its base branch, with their parents.
# Use it to check that every PR has its own merge commit, whose second parent is the PR head.
# Usage: scripts/inspect-deploy-train.sh <deploy-train-branch> [base-branch]

set -euo pipefail

branch="${1:?Usage: $0 <deploy-train-branch> [base-branch]}"
baseBranch="${2:-main}"

printf 'SHA\tPARENTS\tPARENT SHAS\tMESSAGE\n'

gh api "repos/{owner}/{repo}/compare/$baseBranch...$branch" --paginate \
    --jq '.commits[] | [.sha[0:7], (.parents | length), ([.parents[].sha[0:7]] | join(" ")), (.commit.message | split("\n")[0])] | @tsv'
