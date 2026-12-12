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
        repos: { merge: jest.fn() },
        issues: { createComment: jest.fn() },
    },
    graphql: jest.fn(),
};

jest.unstable_mockModule('@actions/github', () => ({
    context: { repo: { owner: 'octo', repo: 'train' } },
    getOctokit: jest.fn(() => octokit),
}));

const github = await import('@actions/github');
const { default: PullRequest } = await import('../src/pull-request.mjs');
const {
    listEligiblePullRequests,
    createMergedBranch,
    openPullRequest,
    getPullRequests,
    closeTrain,
    enableAutoMergePullRequest,
} = await import('../src/github.mjs');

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

beforeEach(() => {
    jest.clearAllMocks();
});

describe('listEligiblePullRequests', () => {
    it('searches, fetches each PR, keeps mergeable ones and limits the count', async () => {
        octokit.rest.search.issuesAndPullRequests.mockResolvedValue({
            data: { items: [{ number: 1 }, { number: 2 }, { number: 3 }] },
        });
        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number, {
                mergeable: pull_number !== 2,
                auto_merge: pull_number === 3 ? { enabled_by: {} } : null,
            }),
        }));

        const result = await listEligiblePullRequests({
            token: 'token',
            label: 'Ready',
            targetBranch: 'main',
            maxPullRequests: 1,
        });

        expect(github.getOctokit).toHaveBeenCalledWith('token');
        expect(octokit.rest.search.issuesAndPullRequests).toHaveBeenCalledWith({
            q: 'repo:octo/train is:pr is:open base:main -review:required -review:changes_requested -is:queued label:"Ready"',
            per_page: 100,
        });
        expect(result).toHaveLength(1);
        expect(result[0]).toBeInstanceOf(PullRequest);
        expect(result[0].getNodeId()).toBe('node-1');
        expect(result[0].getNumber()).toBe(1);
        expect(result[0].getTitle()).toBe('Title 1');
        expect(result[0].getUrl()).toBe('https://example.com/1');
        expect(result[0].getSha()).toBe('sha-1');
        expect(result[0].getBranch()).toBe('branch-1');
        expect(result[0].getMergeable()).toBe(true);
        expect(result[0].getHasAutoMerge()).toBe(false);
    });

    it('marks pull requests that already have auto merge', async () => {
        octokit.rest.search.issuesAndPullRequests.mockResolvedValue({
            data: { items: [{ number: 3 }] },
        });
        octokit.rest.pulls.get.mockResolvedValue({
            data: rawPullRequest(3, { auto_merge: { enabled_by: {} } }),
        });

        const [pullRequest] = await listEligiblePullRequests({
            token: 'token',
            label: 'Ready',
            targetBranch: 'main',
            maxPullRequests: 5,
        });

        expect(pullRequest.getHasAutoMerge()).toBe(true);
    });
});

describe('createMergedBranch', () => {
    const pullRequests = [7, 3].map(number => new PullRequest({
        nodeId: `node-${number}`,
        number,
        title: number === 7 ? 'Seven' : 'Three',
        url: `https://example.com/${number}`,
        sha: `sha-${number}`,
        branch: `branch-${number}`,
        mergeable: true,
        hasAutoMerge: false,
    }));

    it('creates the branch from base and merges every PR', async () => {
        octokit.rest.git.getRef.mockResolvedValue({ data: { object: { sha: 'base-sha' } } });

        const name = await createMergedBranch({ token: 'token', base: 'main', pullRequests });

        expect(name).toBe('deploy-train-to-main/prs-3-7');
        expect(octokit.rest.git.getRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'heads/main',
        });
        expect(octokit.rest.git.createRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'refs/heads/deploy-train-to-main/prs-3-7',
            sha: 'base-sha',
        });
        expect(octokit.rest.repos.merge).toHaveBeenCalledTimes(2);
        expect(octokit.rest.repos.merge).toHaveBeenNthCalledWith(1, {
            owner: 'octo',
            repo: 'train',
            base: name,
            head: 'sha-7',
            commit_message: 'Merge #7 Seven',
        });
        expect(octokit.rest.git.deleteRef).not.toHaveBeenCalled();
    });

    it('deletes the branch and rethrows when a merge fails', async () => {
        const error = new Error('conflict');
        octokit.rest.git.getRef.mockResolvedValue({ data: { object: { sha: 'base-sha' } } });
        octokit.rest.repos.merge.mockRejectedValue(error);

        await expect(
            createMergedBranch({ token: 'token', base: 'main', pullRequests }),
        ).rejects.toBe(error);

        expect(octokit.rest.git.deleteRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'heads/deploy-train-to-main/prs-3-7',
        });
    });
});

describe('openPullRequest', () => {
    it('creates the PR and returns it normalized', async () => {
        octokit.rest.pulls.create.mockResolvedValue({ data: rawPullRequest(9) });

        const result = await openPullRequest({
            token: 'token',
            head: 'train',
            base: 'main',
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
        expect(result.getNodeId()).toBe('node-9');
    });
});

describe('getPullRequests', () => {
    it('returns only open PRs with their auto merge state', async () => {
        octokit.rest.pulls.get.mockImplementation(async ({ pull_number }) => ({
            data: rawPullRequest(pull_number, {
                state: pull_number === 2 ? 'closed' : 'open',
                auto_merge: pull_number === 1 ? { enabled_by: {} } : null,
            }),
        }));

        const result = await getPullRequests({ token: 'token', numbers: [1, 2, 3] });

        expect(result).toEqual([
            {
                id: 'node-1',
                number: 1,
                title: 'Title 1',
                url: 'https://example.com/1',
                branch: 'branch-1',
                sha: 'sha-1',
                hasAutoMerge: true,
                isOpen: true,
            },
            {
                id: 'node-3',
                number: 3,
                title: 'Title 3',
                url: 'https://example.com/3',
                branch: 'branch-3',
                sha: 'sha-3',
                hasAutoMerge: false,
                isOpen: true,
            },
        ]);
    });
});

describe('closeTrain', () => {
    it('returns null when no PR is open for the branch', async () => {
        octokit.rest.pulls.list.mockResolvedValue({ data: [] });

        const result = await closeTrain({ token: 'token', branch: 'train', comment: 'Failed' });

        expect(result).toBeNull();
        expect(octokit.rest.pulls.list).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            state: 'open',
            head: 'octo:train',
        });
        expect(octokit.rest.git.deleteRef).not.toHaveBeenCalled();
    });

    it('comments on and closes each PR, deletes the branch and returns the first title', async () => {
        octokit.rest.pulls.list.mockResolvedValue({
            data: [rawPullRequest(4), rawPullRequest(5)],
        });

        const result = await closeTrain({ token: 'token', branch: 'train', comment: 'Failed' });

        expect(result).toBe('Title 4');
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
        expect(octokit.rest.git.deleteRef).toHaveBeenCalledWith({
            owner: 'octo',
            repo: 'train',
            ref: 'heads/train',
        });
    });
});

describe('enableAutoMergePullRequest', () => {
    it('runs the graphql mutation', async () => {
        await enableAutoMergePullRequest({ token: 'token', pullRequestNodeId: 'node-1' });

        expect(octokit.graphql).toHaveBeenCalledWith(
            expect.stringContaining('enablePullRequestAutoMerge'),
            { owner: 'octo', repo: 'train', pullRequestNodeId: 'node-1' },
        );
    });
});
