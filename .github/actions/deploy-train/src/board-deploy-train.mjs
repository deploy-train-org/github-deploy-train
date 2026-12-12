import DeployTrainBranch from './deploy-train-branch.mjs';

/**
 * Boards PRs on a deploy train, enabling auto merge on them.
 */
export default class BoardDeployTrain {
    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Base branch of the PRs.
     *
     * @type {string}
     */
    #baseBranch;

    /**
     * Title of the train PR.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.baseBranch Base branch of the PRs.
     * @param {string} options.pullRequestTitle Title of the train PR.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the base branch or the title is blank.
     */
    constructor({
        github,
        baseBranch,
        pullRequestTitle,
        log,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        if (!pullRequestTitle) {
            throw new TypeError('Pull request title cannot be blank');
        }

        this.#github = github;
        this.#baseBranch = baseBranch;
        this.#pullRequestTitle = pullRequestTitle;
        this.#log = log;
    }

    /**
     * Enables auto merge directly on a single PR or opens a train PR for several.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {Promise<{ branch?: string, pullRequestUrl: string }>}
     */
    async board(pullRequests) {
        if (pullRequests.length === 1) {
            const [pullRequest] = pullRequests;

            await this.#github.enableAutoMergePullRequest(pullRequest.getNodeId());

            this.#log(`No train needed for #${pullRequest.getNumber()}`);

            return {
                pullRequestUrl: pullRequest.getUrl(),
            };
        }

        const branch = await this.#createTrainBranch(pullRequests);

        const openedPullRequest = await this.#openTrainPullRequest({
            branch,
            pullRequests,
        });

        await this.#github.enableAutoMergePullRequest(openedPullRequest.getNodeId());

        this.#log(`PR opened: ${openedPullRequest.getUrl()}`);

        return {
            branch,
            pullRequestUrl: openedPullRequest.getUrl(),
        };
    }

    /**
     * Creates the branch of the train with every PR merged into it.
     *
     * @param {PullRequest[]} pullRequests PRs to merge.
     * @returns {Promise<string>} Name of the created branch.
     */
    async #createTrainBranch(pullRequests) {
        const pullRequestNumbers = pullRequests.map(pullRequest => pullRequest.getNumber());

        const deployTrainBranch = new DeployTrainBranch({
            baseBranch: this.#baseBranch,
            pullRequestNumbers,
        });

        const branch = deployTrainBranch.getName();

        await this.#github.createMergedBranch({
            baseBranch: this.#baseBranch,
            branch,
            pullRequests,
        });

        this.#log(`Branch ${branch} created with ${pullRequests.length} PRs`);

        return branch;
    }

    /**
     * Opens the PR of the train, listing the boarded PRs in its body.
     *
     * @param {object} options
     * @param {string} options.branch Branch of the train.
     * @param {PullRequest[]} options.pullRequests PRs on the train.
     * @returns {Promise<PullRequest>}
     */
    async #openTrainPullRequest({
        branch,
        pullRequests,
    }) {
        const pullRequestBody = pullRequests
            .map(pullRequest => `- #${pullRequest.getNumber()} ${pullRequest.getTitle()}`)
            .join('\n');

        return this.#github.openPullRequest({
            head: branch,
            baseBranch: this.#baseBranch,
            pullRequestTitle: this.#pullRequestTitle,
            pullRequestBody,
        });
    }
}
