# Architecture review in pull requests

Compare two checkouts with `agentatlas review --base ../base --dir .`.
The command scans both directories and reports added, removed and changed nodes,
added and removed links, and other upstream nodes to review. Upstream traversal
uses both snapshots and goes up to five hops, so removed links can still
identify affected callers.

After v0.6.0 is published, save this workflow as
`.github/workflows/architecture-review.yml`. It uses the same published scanner
for both revisions and does not install or run application code from either
checkout. Fork pull requests get a job summary. Same-repository pull requests
also get one updated comment.

```yaml
name: Architecture review
on:
  pull_request:
    types: [opened, synchronize, reopened]

permissions:
  contents: read
  pull-requests: write

concurrency:
  group: agentatlas-review-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.base.sha }}
          path: base
          persist-credentials: false
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          path: head
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Compare architecture
        run: |
          npx --yes @senthil-sekar/agentatlas@0.6.0 review --base base --dir head --out atlas-review.md
          cat atlas-review.md >> "$GITHUB_STEP_SUMMARY"
      - name: Update architecture comment
        if: github.event.pull_request.head.repo.full_name == github.repository && github.actor != 'dependabot[bot]'
        env:
          GH_TOKEN: ${{ github.token }}
          PR_NUMBER: ${{ github.event.pull_request.number }}
        run: |
          endpoint="repos/$GITHUB_REPOSITORY/issues/$PR_NUMBER/comments"
          comment_id=$(gh api --paginate "$endpoint" --jq '
            .[] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- agentatlas-review -->"))) | .id' | tail -n 1)
          if [ -n "$comment_id" ]; then
            gh api --method PATCH "repos/$GITHUB_REPOSITORY/issues/comments/$comment_id" -F body=@atlas-review.md --silent
          else
            gh api --method POST "$endpoint" -F body=@atlas-review.md --silent
          fi
```
