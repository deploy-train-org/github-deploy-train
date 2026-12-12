import BoardDeployTrain from './board-deploy-train.mjs';
import DeployTrainBranch from './deploy-train-branch.mjs';
import sleep from './sleep.mjs';

/**
 * Calls back the open trains that conflict with the base branch, so that their PRs can board again.
 */
export default class RecallDeployTrain {
    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Base branch of the trains.
     *
     * @type {string}
     */
    #baseBranch;

    /**
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * How many times to look for the mergeability of a train before giving up.
     *
     * @type {number}
     */
    #maxAttempts = 12;

    /**
     * Milliseconds between the looks for the mergeability of a train.
     *
     * @type {number}
     */
    #pollIntervalMilliseconds = 10 * 1000;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.baseBranch Base branch of the trains.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the base branch is blank.
     */
    constructor({
        github,
        baseBranch,
        log,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        this.#github = github;
        this.#baseBranch = baseBranch;
        this.#log = log;
    }

    /**
     * Calls back every open train that conflicts with the base branch.
     *
     * @returns {Promise<void>}
     */
    async recall() {
        const trainPullRequests = await this.#listOpenTrainPullRequests();

        for (const trainPullRequest of trainPullRequests) {
            const current = await this.#fetchWithKnownMergeability({
                number: trainPullRequest.getNumber(),
                attemptsLeft: this.#maxAttempts,
            });

            if (current.hasConflict()) {
                await this.#recallTrain(current);
            }
        }
    }

    /**
     * Lists the open PRs of the base branch that come from a train branch.
     *
     * @returns {Promise<PullRequest[]>}
     */
    async #listOpenTrainPullRequests() {
        const pullRequests = await this.#github.listOpenPullRequests(this.#baseBranch);

        return pullRequests.filter(pullRequest => DeployTrainBranch.isTrainBranch({
            branch: pullRequest.getBranch(),
            baseBranch: this.#baseBranch,
        }));
    }

    /**
     * Fetches a PR again until GitHub has computed whether it can be merged, or until the attempts end.
     *
     * @param {object} options
     * @param {number} options.number Pull request number.
     * @param {number} options.attemptsLeft Attempts left.
     * @returns {Promise<PullRequest>}
     */
    async #fetchWithKnownMergeability({
        number,
        attemptsLeft,
    }) {
        const [pullRequest] = await this.#github.findPullRequestsByNumbers([number]);

        if (pullRequest.isMergeabilityKnown() || attemptsLeft <= 1) {
            return pullRequest;
        }

        await sleep(this.#pollIntervalMilliseconds);

        return this.#fetchWithKnownMergeability({
            number,
            attemptsLeft: attemptsLeft - 1,
        });
    }

    /**
     * Closes the PR of a train, deletes its branch and frees the PRs that were on it.
     *
     * @param {PullRequest} trainPullRequest PR of the train.
     * @returns {Promise<void>}
     */
    async #recallTrain(trainPullRequest) {
        const branch = trainPullRequest.getBranch();

        const pullRequests = await this.#github.listMergedPullRequests({
            baseBranch: this.#baseBranch,
            headBranch: branch,
        });

        await this.#github.closeOpenPullRequests({
            branch,
            comment: 'This deploy train conflicts with the base branch, so it was recalled.',
        });

        await this.#github.deleteBranch(branch);

        await BoardDeployTrain.unboard({
            github: this.#github,
            pullRequests,
        });

        this.#log(`Recalled ${branch}, ${pullRequests.length} PRs can board again`);
    }
}
