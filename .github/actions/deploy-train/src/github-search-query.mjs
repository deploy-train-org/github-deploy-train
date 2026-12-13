/**
 * A search query of the GitHub search API, built one qualifier at a time without changing the earlier queries.
 */
export default class GitHubSearchQuery {
    /**
     * The qualifiers of the query.
     *
     * @type {string[]}
     */
    #qualifiers;

    /**
     * Validates the qualifiers and stores them.
     *
     * @param {string[]} qualifiers The qualifiers of the query.
     * @throws {TypeError} When the qualifiers are not an array of non blank strings.
     */
    constructor(qualifiers) {
        if (!Array.isArray(qualifiers) || !qualifiers.every(qualifier => typeof qualifier === 'string' && qualifier !== '')) {
            throw new TypeError('Qualifiers must be an array of non blank strings');
        }

        this.#qualifiers = [...qualifiers];
    }

    /**
     * Creates the query of the open PRs of a base branch in a repository.
     *
     * @param {object} fields
     * @param {string} fields.owner Repository owner.
     * @param {string} fields.repo Repository name.
     * @param {string} fields.baseBranch Base branch of the PRs.
     * @returns {GitHubSearchQuery}
     * @throws {TypeError} When the owner, the repository or the base branch is blank.
     */
    static ofOpenPullRequests({
        owner,
        repo,
        baseBranch,
    }) {
        return GitHubSearchQuery.#ofPullRequests({
            owner,
            repo,
            baseBranch,
            state: 'open',
        });
    }

    /**
     * Creates the query of the closed PRs of a base branch in a repository, merged ones included.
     *
     * @param {object} fields
     * @param {string} fields.owner Repository owner.
     * @param {string} fields.repo Repository name.
     * @param {string} fields.baseBranch Base branch of the PRs.
     * @returns {GitHubSearchQuery}
     * @throws {TypeError} When the owner, the repository or the base branch is blank.
     */
    static ofClosedPullRequests({
        owner,
        repo,
        baseBranch,
    }) {
        return GitHubSearchQuery.#ofPullRequests({
            owner,
            repo,
            baseBranch,
            state: 'closed',
        });
    }

    /**
     * Creates the query of the PRs of a base branch in a repository that are in a state.
     *
     * @param {object} fields
     * @param {string} fields.owner Repository owner.
     * @param {string} fields.repo Repository name.
     * @param {string} fields.baseBranch Base branch of the PRs.
     * @param {string} fields.state State of the PRs, open or closed.
     * @returns {GitHubSearchQuery}
     * @throws {TypeError} When the owner, the repository or the base branch is blank.
     */
    static #ofPullRequests({
        owner,
        repo,
        baseBranch,
        state,
    }) {
        if (!owner) {
            throw new TypeError('Owner cannot be blank');
        }

        if (!repo) {
            throw new TypeError('Repo cannot be blank');
        }

        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        return new GitHubSearchQuery([
            `repo:${owner}/${repo}`,
            'is:pr',
            `is:${state}`,
            `base:${baseBranch}`,
        ]);
    }

    /**
     * Requires the PRs to have a label.
     *
     * @param {string | null} label Label the PRs must have, or null to leave it out.
     * @returns {GitHubSearchQuery} A new query, or this one when the label is null.
     */
    withLabel(label) {
        if (label === null) {
            return this;
        }

        return this.#with(`label:"${label}"`);
    }

    /**
     * Requires the PRs not to have a label.
     *
     * @param {string | null} label Label the PRs must not have, or null to leave it out.
     * @returns {GitHubSearchQuery} A new query, or this one when the label is null.
     */
    withoutLabel(label) {
        if (label === null) {
            return this;
        }

        return this.#with(`-label:"${label}"`);
    }

    /**
     * Requires or excludes a qualifier.
     *
     * @param {object} options
     * @param {string} options.qualifier Search qualifier.
     * @param {boolean | null} options.enabled True to require it, false to exclude it, null to leave it out.
     * @returns {GitHubSearchQuery} A new query, or this one when enabled is null.
     */
    withQualifier({
        qualifier,
        enabled,
    }) {
        if (enabled === null) {
            return this;
        }

        if (enabled) {
            return this.#with(qualifier);
        }

        return this.#with(`-${qualifier}`);
    }

    /**
     * Returns the query as the text the search API takes.
     *
     * @returns {string}
     */
    toString() {
        return this.#qualifiers.join(' ');
    }

    /**
     * Creates a new query with one more qualifier.
     *
     * @param {string} qualifier Qualifier to add.
     * @returns {GitHubSearchQuery}
     */
    #with(qualifier) {
        return new GitHubSearchQuery([...this.#qualifiers, qualifier]);
    }
}
