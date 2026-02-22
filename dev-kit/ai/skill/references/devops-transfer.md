# DevOps And Transfer

Use this reference for file transfer profiles, project-scoped git actions, Jenkins actions, and deploy profiles.

## Transfer

Inspect transfer profiles first:

```bash
/call {"channel":"mcp","name":"mywork.transferListProfiles","args":{}}
```

Inspect local files before upload:

```bash
/call {"channel":"mcp","name":"mywork.transferListLocalEntries","args":{"dirPath":"/path/to/local/dir"}}
```

Upload with a saved transfer profile:

```bash
/call {"channel":"mcp","name":"mywork.transferUploadFiles","args":{"profileId":"<profileId>","localPaths":["/absolute/file.zip"],"remoteDir":"/tmp/uploads"}}
```

Prefer `profileId` over raw host/username/password when a saved profile exists.

## Project And Git

Inspect saved DevOps projects:

```bash
/call {"channel":"mcp","name":"mywork.devopsListProjects","args":{}}
```

Register a repo, then run a project-scoped git action:

```bash
/call {"channel":"mcp","name":"mywork.devopsSaveProject","args":{"name":"repo-name","localPath":"/path/to/repo"}}
/call {"channel":"mcp","name":"mywork.devopsRunGit","args":{"projectPath":"/path/to/repo","action":"status"}}
```

Prefer `projectId` when the project is already saved. Use `projectPath` as a fallback.

## Jenkins

List saved Jenkins targets:

```bash
/call {"channel":"mcp","name":"mywork.devopsListJenkinsTargets","args":{}}
```

Read job metadata before parameterized builds:

```bash
/call {"channel":"mcp","name":"mywork.devopsDescribeJenkinsJob","args":{"targetId":"<targetId>","jobName":"folder/job-name"}}
```

Trigger a build with a saved target:

```bash
/call {"channel":"mcp","name":"mywork.devopsTriggerJenkinsBuild","args":{"targetId":"<targetId>","jobName":"folder/job-name","params":{"env":"prod"}}}
```

Prefer `targetId` over raw Jenkins base URL and credentials whenever possible.

## Deploy Profiles

List deploy profiles:

```bash
/call {"channel":"mcp","name":"mywork.devopsListDeployProfiles","args":{}}
```

Trigger a deploy profile:

```bash
/call {"channel":"mcp","name":"mywork.devopsTriggerDeployProfile","args":{"profileId":"<profileId>"}}
```

## Gotchas

- Use list/read helpers before mutating remote systems.
- Prefer saved ids over raw secrets and ad-hoc URLs.
- For Jenkins parameterized jobs, read job metadata first so the build payload matches the current job contract.
