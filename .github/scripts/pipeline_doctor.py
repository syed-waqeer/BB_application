"""
Pipeline Doctor - AI Failure Analysis
Analyzes CI/CD pipeline failures using AWS Bedrock and produces a rich report.
"""
import json
import os
import re
import subprocess
import time
import boto3


def extract_errors(text, context_before=3, context_after=8, max_lines=200):
    """Extract error-relevant sections from log text."""
    lines = text.splitlines()
    error_keywords = [
        "error", "failed", "exception", "traceback", "timeout",
        "not found", "denied", "refused", "fatal", "invalid",
        "could not", "cannot", "no such", "missing"
    ]
    matched = []
    for i, line in enumerate(lines):
        lower = line.lower()
        if any(kw in lower for kw in error_keywords):
            matched.append(i)

    # Always keep step headers so the AI can tell which command produced an error.
    selected = {i for i, line in enumerate(lines) if "##[group]Run " in line}
    for idx in matched:
        for j in range(max(0, idx - context_before), min(len(lines), idx + context_after + 1)):
            selected.add(j)

    extracted = [lines[i] for i in sorted(selected)]
    if not extracted:
        extracted = lines[-max_lines:]
    return "\n".join(extracted[-max_lines:])


ANSI_ESCAPE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def fetch_job_log(repo, job_id):
    """Download one job's log. Logs contain colour codes, which newer gh refuses
    to print unless --allow-escape-sequences is given; older gh lacks the flag."""
    endpoint = "repos/{}/actions/jobs/{}/logs".format(repo, job_id)
    result = subprocess.run(
        ["gh", "api", "--allow-escape-sequences", endpoint],
        capture_output=True, text=True, timeout=120
    )
    if result.returncode != 0 and "allow-escape-sequences" in (result.stderr or ""):
        result = subprocess.run(["gh", "api", endpoint], capture_output=True, text=True, timeout=120)
    return result


def fetch_logs(run_id, repo):
    """Fetch failed job logs via GitHub CLI."""
    log_text = ""
    try:
        result = subprocess.run(
            ["gh", "run", "view", run_id, "--repo", repo, "--log-failed"],
            capture_output=True, text=True, timeout=120
        )
        if result.stdout and len(result.stdout.strip()) > 10:
            log_text = result.stdout
    except Exception:
        pass

    if not log_text:
        try:
            jobs_result = subprocess.run(
                ["gh", "api", "repos/{}/actions/runs/{}/jobs".format(repo, run_id), "--jq",
                 '.jobs[] | select(.conclusion == "failure") | "\\(.name)|\\(.id)"'],
                capture_output=True, text=True, timeout=60
            )
            for line in (jobs_result.stdout or "").strip().split("\n"):
                if "|" in line:
                    job_name, job_id = line.split("|", 1)
                    log_result = fetch_job_log(repo, job_id)
                    if log_result.stdout:
                        log_text += "\n=== JOB: {} ===\n{}".format(job_name, log_result.stdout)
        except Exception:
            pass

    return ANSI_ESCAPE.sub("", log_text)


def call_bedrock(filtered_logs):
    """Call AWS Bedrock for AI analysis."""
    prompt = (
        "You are a senior engineer specializing in TypeScript, Node.js (Express), Next.js/React and CI pipelines. "
        "Analyze this CI/CD pipeline failure.\n\n"
        "RULES:\n"
        "- Identify the EXACT error message from the logs\n"
        "- Provide the EXACT file and line number where the error occurs\n"
        "- Give a specific, copy-paste-ready fix showing the before/after code change\n"
        "- Ignore git warnings, Node.js deprecation notices, and checkout messages\n"
        "- Focus on the ROOT CAUSE, not symptoms\n\n"
        'Return ONLY valid JSON:\n'
        '{\n'
        '  "summary": "one sentence - what exactly failed and where",\n'
        '  "root_cause": "the exact error message from the logs with file:line",\n'
        '  "fix": "exact code change: show the wrong line and what it should be changed to",\n'
        '  "suggestions": ["additional actionable suggestion"],\n'
        '  "should_retry": false,\n'
        '  "confidence": 0-100\n'
        '}\n\n'
        "Error logs:\n" + filtered_logs
    )

    region = os.environ.get("BEDROCK_REGION") or "ap-south-2"
    model_id = os.environ.get("BEDROCK_MODEL_ID")
    if not model_id:
        return {
            "summary": "Bedrock model not configured: BEDROCK_MODEL_ID is empty",
            "root_cause": "AI unavailable",
            "fix": "N/A",
            "suggestions": ["Set the BEDROCK_MODEL_ID repository variable to a model ID or inference profile ARN from your AWS account"],
            "confidence": 0
        }

    try:
        bedrock = boto3.client("bedrock-runtime", region_name=region)
        response = bedrock.converse(
            modelId=model_id,
            messages=[{"role": "user", "content": [{"text": prompt}]}],
            inferenceConfig={"maxTokens": 1000, "temperature": 0.1}
        )
        ai_text = response["output"]["message"]["content"][0]["text"]

        try:
            return json.loads(ai_text)
        except json.JSONDecodeError:
            start = ai_text.find("{")
            end = ai_text.rfind("}") + 1
            if start >= 0 and end > start:
                try:
                    return json.loads(ai_text[start:end])
                except json.JSONDecodeError:
                    pass
            return {
                "summary": ai_text[:500],
                "root_cause": "Parse error",
                "fix": "N/A",
                "suggestions": [],
                "confidence": 0
            }
    except Exception as e:
        return {
            "summary": "Bedrock call failed: {}".format(str(e)),
            "root_cause": "AI unavailable",
            "fix": "N/A",
            "suggestions": ["Check AWS credentials and Bedrock access"],
            "confidence": 0
        }


def format_rich_report(ai_result, failed_jobs, repo, run_id, ref):
    """Format the AI result as a markdown table report for GitHub."""
    suggestions = ai_result.get("suggestions", [])
    suggestions_list = "\n".join(["| {} |".format(s) for s in suggestions]) if suggestions else "| None |"

    should_retry = ai_result.get("should_retry", False)
    retry_text = "Yes - safe to retry" if should_retry else "No - fix required before retry"

    fix = ai_result.get("fix", "No specific fix provided")
    confidence = ai_result.get("confidence", 0)

    if confidence >= 80:
        conf_badge = "HIGH - {}%".format(confidence)
    elif confidence >= 50:
        conf_badge = "MEDIUM - {}%".format(confidence)
    else:
        conf_badge = "LOW - {}%".format(confidence)

    failed_jobs_str = ", ".join(failed_jobs)
    summary = ai_result.get("summary", "N/A")
    root_cause = ai_result.get("root_cause", "N/A")

    report_lines = [
        "## Pipeline Doctor - AI Failure Analysis",
        "",
        "| | |",
        "|---|---|",
        "| **Failed Jobs** | `{}` |".format(failed_jobs_str),
        "",
        "---",
        "",
        "### Result Summary",
        "",
        "| Field | Details |",
        "|:------|:--------|",
        "| **Summary** | {} |".format(summary),
        "| **Root Cause** | `{}` |".format(root_cause),
        "| **Should Retry** | {} |".format(retry_text),
        "| **Confidence** | {} |".format(conf_badge),
        "",
        "---",
        "",
        "### Suggested Fix",
        "",
        "```diff",
        fix,
        "```",
        "",
        "---",
        "",
        "### Additional Suggestions",
        "",
        "| Recommendations |",
        "|:----------------|",
        suggestions_list,
        "",
        "---",
        "",
        "> Pipeline Doctor | Repo: `{}` | Run: [#{}](https://github.com/{}/actions/runs/{}) | Branch: `{}`".format(
            repo, run_id, repo, run_id, ref
        ),
        ""
    ]

    return "\n".join(report_lines)


def format_console_report(ai_result, failed_jobs, retry_text, conf_badge):
    """Format a console-friendly report for GitHub Actions logs."""
    border = "=" * 72
    thin = "-" * 72
    fix = ai_result.get("fix", "No specific fix provided")
    suggestions = ai_result.get("suggestions", [])

    lines = [
        "",
        border,
        "  PIPELINE DOCTOR - AI FAILURE ANALYSIS",
        border,
        "  Failed Jobs : {}".format(", ".join(failed_jobs)),
        thin,
        "  Summary     : {}".format(ai_result.get("summary", "N/A")),
        "  Root Cause  : {}".format(ai_result.get("root_cause", "N/A")),
        "  Retry       : {}".format(retry_text),
        "  Confidence  : {}".format(conf_badge),
        thin,
        "  Fix:",
        "  {}".format(fix),
        thin,
        "  Suggestions:",
    ]
    for s in suggestions[:5]:
        lines.append("    - {}".format(s))
    lines.append(border)

    return "\n".join(lines)


def main():
    run_id = os.environ["GITHUB_RUN_ID"]
    repo = os.environ["GITHUB_REPOSITORY"]
    # On pull_request events GITHUB_REF_NAME is "<N>/merge"; the PR branch is GITHUB_HEAD_REF.
    ref = os.environ.get("GITHUB_HEAD_REF") or os.environ["GITHUB_REF_NAME"]
    needs_json = os.environ.get("FAILED_JOBS_INFO", "{}")

    # Extract failure info from needs context
    needs_data = json.loads(needs_json)
    failed_jobs = []
    for job_name, job_info in needs_data.items():
        if job_info.get("result") == "failure":
            failed_jobs.append(job_name)

    if not failed_jobs:
        print("No failed jobs detected. Skipping analysis.")
        with open("failure_report.md", "w") as f:
            f.write("No failures detected.")
        return

    # Wait briefly for logs to be available
    time.sleep(5)

    # Fetch logs
    log_text = fetch_logs(run_id, repo)
    if log_text:
        filtered_logs = extract_errors(log_text)
    else:
        filtered_logs = "Failed jobs: {}\nNo detailed logs available.".format(", ".join(failed_jobs))

    # Call Bedrock for analysis
    ai_result = call_bedrock(filtered_logs)

    # Determine retry and confidence text
    should_retry = ai_result.get("should_retry", False)
    retry_text = "Yes - safe to retry" if should_retry else "No - fix required before retry"
    confidence = ai_result.get("confidence", 0)
    if confidence >= 80:
        conf_badge = "HIGH {}%".format(confidence)
    elif confidence >= 50:
        conf_badge = "MEDIUM {}%".format(confidence)
    else:
        conf_badge = "LOW {}%".format(confidence)

    # Generate rich report (for PR comment and job summary)
    report = format_rich_report(ai_result, failed_jobs, repo, run_id, ref)

    with open("failure_report.md", "w") as f:
        f.write(report)

    # Print console-friendly version
    console_report = format_console_report(ai_result, failed_jobs, retry_text, conf_badge)
    print(console_report)

    # Post as PR comment if PR exists
    try:
        pr_result = subprocess.run(
            ["gh", "pr", "list", "--repo", repo, "--head", ref, "--state", "open", "--json", "number", "--jq", ".[0].number"],
            capture_output=True, text=True, timeout=30
        )
        pr_number = pr_result.stdout.strip()
        if pr_number:
            subprocess.run(
                ["gh", "pr", "comment", pr_number, "--body-file", "failure_report.md"],
                timeout=30
            )
            print("Posted failure analysis to PR #{}".format(pr_number))
    except Exception as e:
        print("Could not post to PR: {}".format(e))

    # Write to GitHub Actions Job Summary
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY", "")
    if summary_path:
        with open(summary_path, "a") as sf:
            sf.write(report)


if __name__ == "__main__":
    main()
