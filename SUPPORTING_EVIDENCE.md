# Supporting Evidence

This document collects the supporting evidence for **LocalAI Studio**: project screenshots, workflows, repository links, and areas where measured results can be added.

## Project Links

- [GitHub repository](https://github.com/Kumar-Saurabh-Tiwari/My-LLM-Studio)
- [Project README](./README.md)
- [Dashboard screenshot](./assets/dashboard.png)
- [AI Analyzer start/workflow screenshot](./assets/analyzer-1.png)
- [AI Analyzer result screenshot](./assets/analyzer-2.png)
- [LAN and development launcher](./scripts/dev.ps1)

## Dashboard and System Monitoring

![LocalAI Studio dashboard](./assets/dashboard.png)

The dashboard provides a single view of:

- CPU, RAM, GPU, disk, network, and Ollama status;
- installed and running model inventory;
- live system telemetry;
- AI request and success summaries;
- recent conversations.

## AI Analyzer Before, During, and After

### Before: Input and Instructions

![AI Analyzer input and instructions](./assets/analyzer-1.png)

The workflow begins with an uploaded image or document, a selected instruction or preset, and optional additional context.

### During: Local Analysis

The screenshot shows the AI Analyzer preparing instruction-specific details, collecting input, and reporting local processing progress.

### After: Analysis Result

![AI Analyzer generated result](./assets/analyzer-2.png)

The result section presents structured findings, extracted or inferred details, observations, and interpretations for the uploaded image.

## Workflow Automation

The repository includes an automated development launcher in [`scripts/dev.ps1`](./scripts/dev.ps1). It automates the setup needed to run LocalAI Studio:

1. Detects the active LAN IPv4 address.
2. Detects the Windows environment.
3. Configures firewall rules for the frontend, backend, and Ollama ports when available.
4. Starts Ollama in LAN-accessible mode.
5. Starts the frontend and backend development servers.
6. Prints the local and mobile access URLs.

This reduces manual setup for local development and makes the application accessible to trusted devices on the same network.

## Prompt Evidence

The AI Analyzer supports reusable instruction presets and custom instructions. A representative prompt is:

```text
Analyze this content and provide key points and recommendations.
```

Additional supported presets include:

- Detailed analysis;
- Extract information;
- Screenshot explanation;
- Compare files;
- Stock/market chart review;
- Business review.

## Before vs. After

Use this table to document a concrete improvement after testing:

| Area | Before | After | Evidence |
|---|---|---|---|
| AI analysis workflow | Manual upload, prompt entry, and result review | Guided local workflow with presets and structured result output | [Analyzer screenshots](./assets/analyzer-1.png) and [result screenshot](./assets/analyzer-2.png) |
| LAN setup | Add and configure network, firewall, and server settings manually | Launcher automates network and service setup | [`scripts/dev.ps1`](./scripts/dev.ps1) |
| Local monitoring | Check system and model status separately | View telemetry and model state in one dashboard | [Dashboard screenshot](./assets/dashboard.png) |
| Setup time | _Add measured baseline_ | _Add measured result_ | _Attach test log or screenshot_ |
| Analysis completion time | _Add measured baseline_ | _Add measured result_ | _Attach benchmark or recording_ |

## Metrics and Results

The following metrics should be measured and replaced with real project-specific results:

- Setup time with the launcher versus manual setup;
- Number of manual steps before and after the automation;
- AI response success rate;
- Average response time;
- CPU, RAM, GPU, and disk usage during representative tasks;
- OCR extraction accuracy by document type;
- Percentage of uploaded files successfully analyzed;
- Number of supported workflows and tools.

No benchmark claims are included here until measurements are recorded.

## Documentation and External Resources

Add any applicable links here:

- Live demo: _Add URL_
- Demo video: _Add URL_
- Notion project documentation: _Add URL_
- Custom GPT or automation: _Add URL_
- Workflow video or GIF: _Add URL_
- Presentation or case study: _Add URL_
- Additional prompt screenshots: _Add files and links_
- Benchmark report: _Add file or URL_

## Submission Checklist

- [x] Project repository link included;
- [x] Dashboard screenshot included;
- [x] AI Analyzer workflow screenshots included;
- [x] Workflow automation documented;
- [x] README linked;
- [ ] Before-and-after metrics measured;
- [ ] Demo video or recording attached;
- [ ] External Notion/project/custom GPT link added;
- [ ] Automated benchmark results attached;
