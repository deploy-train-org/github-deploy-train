export const searchPullRequestsQuery = `
    query(
        $search: String!
        $maxPullRequests: Int!
    ) {
        search(
            query: $search
            type: ISSUE
            first: $maxPullRequests
        ) {
            nodes {
                ... on PullRequest {
                    id
                    number
                    title
                    url
                    headRefName
                    headRefOid
                    autoMergeRequest {
                        enabledAt
                    }
                }
            }
        }
    }
`;

export const mergeStateStatusQuery = `
    query(
        $pullRequestId: ID!
    ) {
        node(
            id: $pullRequestId
        ) {
            ... on PullRequest {
                mergeStateStatus
            }
        }
    }
`;

export const enableAutoMergeMutation = `
    mutation(
        $pullRequestNodeId: ID!
    ) {
        enablePullRequestAutoMerge(
            input: {
                pullRequestId: $pullRequestNodeId
                mergeMethod: MERGE
            }
        ) {
            clientMutationId
        }
    }
`;
