import { jest } from '@jest/globals';

const octokit = {
    rest: {
        search: { issuesAndPullRequests: jest.fn() },
        pulls: {
            get: jest.fn(),
            create: jest.fn(),
            list: jest.fn(),
            update: jest.fn(),
        },
        git: {
            getRef: jest.fn(),
            createRef: jest.fn(),
            deleteRef: jest.fn(),
        },
        repos: {
            merge: jest.fn(),
            compareCommitsWithBasehead: jest.fn(),
            listPullRequestsAssociatedWithCommit: jest.fn(),
        },
        issues: {
            createComment: jest.fn(),
            addLabels: jest.fn(),
            removeLabel: jest.fn(),
        },
    },
    graphql: jest.fn(),
    paginate: jest.fn(),
};

jest.unstable_mockModule('@actions/github', () => ({
    context: { repo: { owner: 'octo', repo: 'train' } },
    getOctokit: jest.fn(() => octokit),
}));

const github = await import('@actions/github');
const { default: PullRequest } = await import('../src/pull-request.mjs');
const { default: GitHub } = await import('../src/github.mjs');

function rawPullRequest(number, overrides = {}) {
    return {
        node_id: `node-${number}`,
        number,
        title: `Title ${number}`,
        html_url: `https://example.com/${number}`,
        state: 'open',
        auto_merge: null,
        mergeable: true,
        head: { sha: `sha-${number}`, ref: `branch-${number}` },
        ...overrides,
    };
}

let gitHub;

beforeEach(() => {
    jest.clearAllMocks();
    gitHub = new GitHub('token');
});

describe('searchPullRequests', () => {
    beforeEach(() => {
        octokit.rest.search.issuesAndPullRequests.mockResolvedValue({
            data: { items: [{ number: 1 }, { number: 2 }, { number: 3 }] },
        });
        const autoMerges = {
            3: { enabled_by: {} },
        };

        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number, {
                mergeable: pull_number !== 2,
                auto_merge: autoMerges[pull_number] ?? null,
            }),
        }));
    });

    it('turns every criterion into a search qualifier', async () => {
        await gitHub.searchPullRequests({
            baseBranch: 'main',
            label: 'Ready',
            excludedLabel: 'Done',
            reviewRequired: false,
            changesRequested: false,
            queued: false,
        });

        expect(github.getOctokit).toHaveBeenCalledWith('token');
        expect(octokit.rest.search.issuesAndPullRequests).toHaveBeenCalledWith({
            q: 'repo:octo/train is:pr is:open base:main label:"Ready" -label:"Done" -review:required -review:changes_requested -is:queued',
            per_page: 100,
        });
    });

    it('returns every PR found, without filtering them', async () => {
        const result = await gitHub.searchPullRequests({ baseBranch: 'main' });

        expect(result.map(pullRequest => pullRequest.getNumber())).toEqual([1, 2, 3]);
        expect(result[0]).toBeInstanceOf(PullRequest);
        expect(result[1].getMergeable()).toBe(false);
        expect(result[2].getHasAutoMerge()).toBe(true);
    });
});

describe('listClosedPullRequestNumbers', () => {
    it('lists the numbers of the closed PRs that have the label', async () => {
        octokit.rest.search.issuesAndPullRequests.mockResolvedValue({
            data: { items: [{ number: 4 }, { number: 9 }] },
        });

        const result = await gitHub.listClosedPullRequestNumbers({
            baseBranch: 'main',
            label: 'Ready',
        });

        expect(result).toEqual([4, 9]);
        expect(octokit.rest.search.issuesAndPullRequests).toHaveBeenCalledWith({
            q: 'repo:octo/train is:pr is:closed base:main label:"Ready"',
            per_page: 100,
        });
    });
});

describe('listOpenPullRequests', () => {
    it('lists the open PRs of the base branch', async () => {
        octokit.rest.pulls.list.mockResolvedValue({ data: [{ number: 4 }, { number: 5 }] });
        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number),
        }));

        const result = await gitHub.listOpenPullRequests('main');

        expect(octokit.rest.pulls.list).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            state: 'open',
            base: 'main',
            per_page: 100,
        });
        expect(result.map(pullRequest => pullRequest.getNumber())).toEqual([4, 5]);
    });
});

function rollup(...contexts) {
    return {
        node: {
            commits: {
                nodes: [
                    {
                        commit: {
                            statusCheckRollup: {
                                contexts: { nodes: contexts },
                            },
                        },
                    },
                ],
            },
        },
    };
}

describe('hasFailedRequiredCheck', () => {
    it.each([
        [{ conclusion: 'FAILURE', isRequired: true }, true],
        [{ conclusion: 'TIMED_OUT', isRequired: true }, true],
        [{ state: 'ERROR', isRequired: true }, true],
        [{ state: 'FAILURE', isRequired: true }, true],
        [{ conclusion: 'FAILURE', isRequired: false }, false],
        [{ conclusion: 'SUCCESS', isRequired: true }, false],
        [{ conclusion: 'CANCELLED', isRequired: true }, false],
        [{ conclusion: null, isRequired: true }, false],
        [{ state: 'PENDING', isRequired: true }, false],
    ])('tells whether %p makes the train failed: %p', async (context, expected) => {
        octokit.graphql.mockResolvedValue(rollup({ conclusion: 'SUCCESS', isRequired: true }, context));

        const result = await gitHub.hasFailedRequiredCheck('node-1');

        expect(result).toBe(expected);
        expect(octokit.graphql).toHaveBeenCalledWith(
            expect.stringContaining('isRequired(pullRequestId: $pullRequestNodeId)'),
            { pullRequestNodeId: 'node-1' },
        );
    });

    it('has not failed when the commit has no checks', async () => {
        octokit.graphql.mockResolvedValue({
            node: { commits: { nodes: [{ commit: { statusCheckRollup: null } }] } },
        });

        const result = await gitHub.hasFailedRequiredCheck('node-1');

        expect(result).toBe(false);
    });
});

describe('getBranchSha', () => {
    it('reads the commit the branch points to', async () => {
        octokit.rest.git.getRef.mockResolvedValue({ data: { object: { sha: 'base-sha' } } });

        const result = await gitHub.getBranchSha('main');

        expect(result).toBe('base-sha');
        expect(octokit.rest.git.getRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'heads/main',
        });
    });
});

describe('createBranch', () => {
    it('creates the branch at the commit', async () => {
        await gitHub.createBranch({
            branch: 'merged',
            sha: 'base-sha',
        });

        expect(octokit.rest.git.createRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'refs/heads/merged',
            sha: 'base-sha',
        });
    });
});

describe('mergeCommitIntoBranch', () => {
    const options = {
        branch: 'merged',
        sha: 'sha-7',
        message: 'Merge #7 Seven',
    };

    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('merges the commit into the branch', async () => {
        octokit.rest.repos.merge.mockResolvedValue({});

        const result = await gitHub.mergeCommitIntoBranch(options);

        expect(result).toEqual({
            merged: true,
            conflicts: false,
            error: null,
        });
        expect(octokit.rest.repos.merge).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            base: 'merged',
            head: 'sha-7',
            commit_message: 'Merge #7 Seven',
        });
    });

    it('reports a conflict without trying again', async () => {
        octokit.rest.repos.merge.mockRejectedValue(Object.assign(new Error('Merge conflict'), { status: 409 }));

        const result = await gitHub.mergeCommitIntoBranch(options);

        expect(result).toEqual({
            merged: false,
            conflicts: true,
            error: null,
        });
        expect(octokit.rest.repos.merge).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['a server error', Object.assign(new Error('Server error'), { status: 500 })],
        ['no answer', new Error('socket hang up')],
        ['too many requests', Object.assign(new Error('Too many'), { status: 429 })],
        ['a rate limit', Object.assign(new Error('API rate limit exceeded'), { status: 403 })],
    ])('merges again after %s', async (_, error) => {
        octokit.rest.repos.merge
            .mockRejectedValueOnce(error)
            .mockResolvedValue({});

        const promise = gitHub.mergeCommitIntoBranch(options);
        await jest.advanceTimersByTimeAsync(1000);
        const result = await promise;

        expect(result.merged).toBe(true);
        expect(octokit.rest.repos.merge).toHaveBeenCalledTimes(2);
    });

    it.each([
        ['forbidden', Object.assign(new Error('Resource not accessible'), { status: 403 })],
        ['not found', Object.assign(new Error('Not found'), { status: 404 })],
    ])('reports a failure without trying again when GitHub answers %s', async (_, error) => {
        octokit.rest.repos.merge.mockRejectedValue(error);

        const result = await gitHub.mergeCommitIntoBranch(options);

        expect(result).toEqual({
            merged: false,
            conflicts: false,
            error,
        });
        expect(octokit.rest.repos.merge).toHaveBeenCalledTimes(1);
    });

    it('reports a failure with the last error after three tries', async () => {
        const failure = Object.assign(new Error('Server error'), { status: 500 });
        octokit.rest.repos.merge.mockRejectedValue(failure);

        const promise = gitHub.mergeCommitIntoBranch(options);
        await jest.advanceTimersByTimeAsync(1000 + 2000);
        const result = await promise;

        expect(result).toEqual({
            merged: false,
            conflicts: false,
            error: failure,
        });
        expect(octokit.rest.repos.merge).toHaveBeenCalledTimes(3);
    });
});

describe('openPullRequest', () => {
    it('creates the PR and returns it normalized', async () => {
        octokit.rest.pulls.create.mockResolvedValue({ data: rawPullRequest(9) });
        octokit.rest.pulls.get.mockResolvedValue({ data: rawPullRequest(9) });

        const result = await gitHub.openPullRequest({
            head: 'train',
            baseBranch: 'main',
            pullRequestTitle: 'Train',
            pullRequestBody: 'Body',
        });

        expect(octokit.rest.pulls.create).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            head: 'train',
            base: 'main',
            title: 'Train',
            body: 'Body',
        });
        expect(octokit.rest.pulls.get).toHaveBeenCalledWith(expect.objectContaining({ pull_number: 9 }));
        expect(result.getNodeId()).toBe('node-9');
    });
});

describe('findPullRequestByNumber', () => {
    it('fetches the PR as a PullRequest', async () => {
        octokit.rest.pulls.get.mockResolvedValue({ data: rawPullRequest(7) });

        const result = await gitHub.findPullRequestByNumber(7);

        expect(result).toBeInstanceOf(PullRequest);
        expect(result.getNumber()).toBe(7);
    });
});

describe('findPullRequestByNumber mergeability', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('fetches an open PR again until GitHub computes whether it can be merged', async () => {
        octokit.rest.pulls.get
            .mockResolvedValueOnce({ data: rawPullRequest(7, { mergeable: null }) })
            .mockResolvedValueOnce({ data: rawPullRequest(7, { mergeable: false }) });

        const promise = gitHub.findPullRequestByNumber(7);
        await jest.advanceTimersByTimeAsync(1000);
        const result = await promise;

        expect(octokit.rest.pulls.get).toHaveBeenCalledTimes(2);
        expect(result.hasConflict()).toBe(true);
    });

    it('waits longer before each fetch, up to 15 seconds, and gives up after twelve attempts', async () => {
        octokit.rest.pulls.get.mockResolvedValue({ data: rawPullRequest(7, { mergeable: null }) });

        const promise = gitHub.findPullRequestByNumber(7);

        for (const delay of [1, 2, 4, 8, 15, 15, 15, 15, 15, 15, 15]) {
            const fetchesBefore = octokit.rest.pulls.get.mock.calls.length;

            await jest.advanceTimersByTimeAsync(delay * 1000 - 1);
            expect(octokit.rest.pulls.get).toHaveBeenCalledTimes(fetchesBefore);

            await jest.advanceTimersByTimeAsync(1);
            expect(octokit.rest.pulls.get).toHaveBeenCalledTimes(fetchesBefore + 1);
        }

        const result = await promise;

        expect(octokit.rest.pulls.get).toHaveBeenCalledTimes(12);
        expect(result.hasConflict()).toBe(false);
    });

    it('does not wait for a PR that is not open', async () => {
        octokit.rest.pulls.get.mockResolvedValue({ data: rawPullRequest(7, { mergeable: null, state: 'closed' }) });

        await gitHub.findPullRequestByNumber(7);

        expect(octokit.rest.pulls.get).toHaveBeenCalledTimes(1);
    });
});

describe('findPullRequestsByNumbers', () => {
    it('fetches each PR in order', async () => {
        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number),
        }));

        const result = await gitHub.findPullRequestsByNumbers([3, 1]);

        expect(result.map(pullRequest => pullRequest.getNumber())).toEqual([3, 1]);
        expect(result[0]).toBeInstanceOf(PullRequest);
    });
});

describe('listMergedPullRequests', () => {
    function commit(sha, parents) {
        return { sha, parents: parents.map(parent => ({ sha: parent })) };
    }

    function mockCommits(commits) {
        octokit.paginate.mockImplementation(async (route, parameters, mapFunction) => mapFunction({ data: { commits } }));
    }

    beforeEach(() => {
        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number),
        }));
        octokit.rest.repos.listPullRequestsAssociatedWithCommit.mockImplementation(async ({ commit_sha }) => ({
            data: [
                rawPullRequest(99, { head: { sha: 'train-head', ref: 'train' } }),
                rawPullRequest(Number(commit_sha.replace('head-', '')), { head: { sha: commit_sha, ref: 'b' } }),
            ],
        }));
    });

    it('follows the first parents and reads the second parent of each merge', async () => {
        mockCommits([
            commit('head-1', ['base']),
            commit('merge-1', ['base', 'head-1']),
            commit('head-2', ['base']),
            commit('merge-2', ['merge-1', 'head-2']),
        ]);

        const result = await gitHub.listMergedPullRequests({ baseBranch: 'main', headBranch: 'train' });

        expect(result.map(pullRequest => pullRequest.getNumber())).toEqual([1, 2]);
        expect(octokit.paginate).toHaveBeenCalledWith(
            octokit.rest.repos.compareCommitsWithBasehead,
            {
                owner: 'octo',
                repo: 'train',
                basehead: 'main...train',
                per_page: 100,
            },
            expect.any(Function),
        );
    });

    async function listNumbers() {
        const result = await gitHub.listMergedPullRequests({ baseBranch: 'main', headBranch: 'train' });

        return result.map(pullRequest => pullRequest.getNumber());
    }

    it('does not depend on the order of the commits', async () => {
        mockCommits([
            commit('merge-2', ['merge-1', 'head-2']),
            commit('head-1', ['base']),
            commit('head-2', ['base']),
            commit('merge-1', ['base', 'head-1']),
        ]);

        expect(await listNumbers()).toEqual([1, 2]);
    });

    it('skips the commits and the merges made inside the PRs', async () => {
        mockCommits([
            commit('head-1', ['inner', 'other']),
            commit('inner', ['base']),
            commit('other', ['base']),
            commit('merge-1', ['base', 'head-1']),
        ]);

        expect(await listNumbers()).toEqual([1]);
    });

    it('reads every merged parent of an octopus merge in order', async () => {
        mockCommits([
            commit('head-1', ['base']),
            commit('head-2', ['base']),
            commit('head-3', ['base']),
            commit('octopus', ['base', 'head-1', 'head-2', 'head-3']),
            commit('head-4', ['base']),
            commit('merge', ['octopus', 'head-4']),
        ]);

        expect(await listNumbers()).toEqual([1, 2, 3, 4]);
    });

    it('returns nothing for a root commit', async () => {
        mockCommits([commit('root', [])]);

        expect(await listNumbers()).toEqual([]);
    });

    it('fails when a commit on the train line has a single parent', async () => {
        mockCommits([
            commit('head-1', ['base']),
            commit('plain', ['base']),
            commit('merge-1', ['plain', 'head-1']),
        ]);

        await expect(listNumbers()).rejects.toThrow('Commit plain is not a merge commit');
    });

    it('returns nothing when the branch has no commits', async () => {
        mockCommits([]);

        const result = await gitHub.listMergedPullRequests({ baseBranch: 'main', headBranch: 'train' });

        expect(result).toEqual([]);
    });

    it('fails when no PR has the commit as head', async () => {
        octokit.rest.repos.listPullRequestsAssociatedWithCommit.mockResolvedValue({ data: [] });
        mockCommits([commit('merge-1', ['base', 'head-1'])]);

        await expect(gitHub.listMergedPullRequests({ baseBranch: 'main', headBranch: 'train' }))
            .rejects.toThrow('No pull request has head-1 as head');
    });
});

describe('closeOpenPullRequests', () => {
    it('does nothing when no PR is open for the branch', async () => {
        octokit.rest.pulls.list.mockResolvedValue({ data: [] });

        const result = await gitHub.closeOpenPullRequests({ branch: 'train', comment: 'Failed' });

        expect(result).toEqual([]);
        expect(octokit.rest.pulls.list).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            state: 'open',
            head: 'octo:train',
        });
        expect(octokit.rest.issues.createComment).not.toHaveBeenCalled();
        expect(octokit.rest.pulls.update).not.toHaveBeenCalled();
    });

    it('comments on and closes each PR', async () => {
        octokit.rest.pulls.list.mockResolvedValue({
            data: [rawPullRequest(4), rawPullRequest(5)],
        });

        const result = await gitHub.closeOpenPullRequests({ branch: 'train', comment: 'Failed' });

        expect(result).toEqual([4, 5]);
        expect(octokit.rest.issues.createComment).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            issue_number: 5,
            body: 'Failed',
        });
        expect(octokit.rest.pulls.update).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            pull_number: 4,
            state: 'closed',
        });
        expect(octokit.rest.git.deleteRef).not.toHaveBeenCalled();
    });
});

describe('deleteBranch', () => {
    it('deletes the branch ref', async () => {
        await gitHub.deleteBranch('train');

        expect(octokit.rest.git.deleteRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'heads/train',
        });
    });
});

describe('addLabelToPullRequest', () => {
    it('adds the label to the PR', async () => {
        await gitHub.addLabelToPullRequest({ number: 8, label: 'Some label' });

        expect(octokit.rest.issues.addLabels).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            issue_number: 8,
            labels: ['Some label'],
        });
    });
});

describe('removeLabelFromPullRequest', () => {
    it('removes the label from the PR', async () => {
        await gitHub.removeLabelFromPullRequest({ number: 8, label: 'Some label' });

        expect(octokit.rest.issues.removeLabel).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            issue_number: 8,
            name: 'Some label',
        });
    });

    it('does nothing when the PR does not have the label', async () => {
        octokit.rest.issues.removeLabel.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));

        await expect(gitHub.removeLabelFromPullRequest({ number: 8, label: 'Some label' })).resolves.toBeUndefined();
    });

    it('rethrows any other error', async () => {
        const error = Object.assign(new Error('Server error'), { status: 500 });
        octokit.rest.issues.removeLabel.mockRejectedValue(error);

        await expect(gitHub.removeLabelFromPullRequest({ number: 8, label: 'Some label' })).rejects.toBe(error);
    });
});

describe('isInMergeQueue', () => {
    it.each([true, false])('reads whether the PR is in the merge queue: %p', async isInMergeQueue => {
        octokit.graphql.mockResolvedValue({ node: { isInMergeQueue } });

        const result = await gitHub.isInMergeQueue('node-1');

        expect(result).toBe(isInMergeQueue);
        expect(octokit.graphql).toHaveBeenCalledWith(
            expect.stringContaining('isInMergeQueue'),
            { pullRequestNodeId: 'node-1' },
        );
    });
});

describe('enableAutoMergePullRequest', () => {
    it('runs the graphql mutation', async () => {
        await gitHub.enableAutoMergePullRequest('node-1');

        expect(octokit.graphql).toHaveBeenCalledWith(
            expect.stringContaining('enablePullRequestAutoMerge'),
            { owner: 'octo', repo: 'train', pullRequestNodeId: 'node-1' },
        );
    });
});
