/**
 * The commits a deploy train branch has beyond its target branch.
 */
export default class DeployTrainCommits {
    /**
     * Commits of the train.
     *
     * @type {Commit[]}
     */
    #commits;

    /**
     * Commits by SHA.
     *
     * @type {Map<string, Commit>}
     */
    #commitsBySha = new Map();

    /**
     * SHAs of every commit that is the parent of another one.
     *
     * @type {Set<string>}
     */
    #parentShas = new Set();

    /**
     * Validates and indexes the commits.
     *
     * @param {Commit[]} commits Commits in any order.
     * @throws {TypeError} When the commits are not an array.
     */
    constructor(commits) {
        if (!Array.isArray(commits)) {
            throw new TypeError('Commits must be an array');
        }

        for (const commit of commits) {
            this.#commitsBySha.set(commit.getSha(), commit);

            for (const parentSha of commit.getParentShas()) {
                this.#parentShas.add(parentSha);
            }
        }

        this.#commits = commits;
    }

    /**
     * Finds the head commits of the PRs from the merge commits of the train.
     * Follows the first parents from the branch tip, which is the only commit that is not a parent of another.
     * Every parent after the first is a PR head, so an octopus merge yields several.
     * The order of the commits does not matter and merges made inside the PRs are skipped.
     *
     * @returns {string[]} Head commit SHAs in merge order.
     * @throws {Error} When a commit on the train line is not a merge commit.
     */
    getPullRequestHeadShas() {
        const mergedParentShasByMerge = [];

        let current = this.#findTipCommit();

        while (current) {
            if (!current.isMerge()) {
                throw new Error(`Commit ${current.getSha()} is not a merge commit`);
            }

            const firstParentSha = current.getFirstParentSha();
            const mergedParentShas = current.getMergedParentShas();

            mergedParentShasByMerge.push(mergedParentShas);

            current = this.#findCommitBySha(firstParentSha);
        }

        return mergedParentShasByMerge.reverse().flat();
    }

    /**
     * Finds the branch tip, the only commit that is not a parent of another.
     *
     * @returns {Commit | undefined} The tip, or undefined when there are no commits.
     */
    #findTipCommit() {
        return this.#commits.find(commit => !this.#isParentCommit(commit));
    }

    /**
     * Tells whether another commit has the given commit as a parent.
     *
     * @param {Commit} commit Commit to check.
     * @returns {boolean}
     */
    #isParentCommit(commit) {
        return this.#parentShas.has(commit.getSha());
    }

    /**
     * Finds a commit by SHA.
     *
     * @param {string} sha Commit SHA.
     * @returns {Commit | undefined} The commit, or undefined when it is not one of the train commits.
     */
    #findCommitBySha(sha) {
        return this.#commitsBySha.get(sha);
    }
}
