# Qwen-Image-3.5 API planning with MCP server

Ask your agent to break a retouching job into reviewable steps. The logo and handle stay on the checklist even when the next edit only changes the lid.

**3.5 planning stays offline.** Only an explicitly approved 2.1 task can generate an image and incur a charge.

[Qwen-Image-3.5 API](https://beatapi.io/qwen-image-3-5-api) · [EP19 on Spotify](https://open.spotify.com/episode/4C0ajkR5HI7aRy1VMzPmg2) · [2.1 API docs](https://beatapi.io/docs/api-reference/image-api/qwen-image-2-1) · [BeatAPI pricing](https://beatapi.io/pricing)

Use the [Qwen-Image-3.5 guide](https://beatapi.gitbook.io/beatapi/model-guides/qwen-image-3-5-api-guide) to plan a separate pass for transparent output.

![MCP server for offline planning](assets/cover.svg)

## Connect over stdio

Use Node.js 20 or later. From a checkout, run `node server.js`. For a client that starts the server by name, install the pinned command first.

```sh
name=qwen-image-3-5-mcp
npm install --global \
  "@beatapi/$name@0.1.0"
```

Make sure the client can find `qwen-image-3-5-mcp` on its PATH. Add this stdio configuration to the client.

```json
{
  "mcpServers": {
    "qwen35": {
      "args": [],
      "command":
        "qwen-image-3-5-mcp"
    }
  }
}
```

Ask your agent to call **plan35** with this brief.

```json
{
  "prompt":
    "Cut out the mug.",
  "references": ["mug.png"],
  "keep": ["logo"],
  "edits": [
    "Make the lid blue."
  ],
  "transparent": true
}
```

The text result contains JSON with two steps and an alpha check. Call **compare21** only for an explicit 2.1 comparison, for example with `{"prompt":"A blue mug"}`. Its result contains an unsent request body.

For a local container, run these commands from the checkout.

```sh
docker build \
  -t qwen35-brief .
docker run --rm -i \
  --network none \
  qwen35-brief
```

## What the planner checks

Keep credentials out of prompts and briefs. Offline plans repeat your input.

- Start with a prompt. Add up to 10 distinct references, 20 details to keep and 100 follow-up edits. Each compiled instruction can contain up to 5,000 characters.
- Choose a delivery preset of 1K or 2K and an optional ratio such as 1:1 or 16:9. For transparent output choose PNG or WebP. These are planning rules for this tool.
- Use simple image filenames or clean public HTTPS file URLs without credentials or query strings. File contents, DNS and reachability are never checked.
- Plans contain ordered steps, review checks and delivery settings. Every offline result has `submitted: false`. An invalid brief stops locally. There is no automatic retry or model switch.

The 2.1 export and paid task each accept one prompt. Remove later edits and replace local filenames with public HTTPS links. Prompt rewriting is off. The export alone sends nothing.

## Optional paid 2.1 comparison

Set `BEATAPI_STATE_DIR` to an absolute private directory (mode 0700) on persistent storage shared by your workers for this account. Use one stable job name per intended charge, 8–64 lowercase letters, digits, hyphens or underscores, starting with a letter or digit. Keep the same directory and job name across restarts.

Keep the client configuration above free of secrets. Inject `BEATAPI_API_KEY` through the host's secret manager. For a paid call the operator must also set `BEATAPI_APPROVE_JOB` to the exact confirmation below in the server process. Grant this only to a trusted client for the approved job. Remove it after use.

**live21** charges for one image when authorized. Review the brief first. Example arguments for one paid 2.1 comparison follow.

```json
{
  "brief": {
    "prompt": "A blue mug",
    "resolution": "1K"
  },
  "job": "mug-blue-01",
  "confirm":
 "PAY 2.1 1K x1 mug-blue-01"
}
```

Use **resume21** with only `task_id` to check an existing task. The offline container above has no network. For paid use provide HTTPS egress, a writable private persistent mount for the node user and host-managed secrets.

Confirm exactly `PAY 2.1 1K x1` or `PAY 2.1 2K x1` followed by a space and the job name. Check pricing first. Each job sends at most one create request from that journal. Changing the name or losing the journal can allow a new charge.

Save `task_id`. The client waits as directed for up to three status checks with a 15-second total sleep budget. Resume by ID for queued, processing or check_required results. A repeated job returns the recorded ID or stops. For unknown or conflicting jobs, reconcile in the dashboard before any new submission. A failed task stops. A successful task returns an image URL. Treat the URL as private.

MIT © BeatAPI
