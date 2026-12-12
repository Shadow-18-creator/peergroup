# PeerGroup
### A Peer-to-Peer Learning, Collaboration & AI-Powered Project Evaluation Platform

PeerGroup is a collaborative learning platform designed to help students learn from one another, work on projects, share knowledge, raise concerns, and improve their technical skills through community-driven collaboration.

Its key differentiator is **Adaption AI**, an AI-powered project evaluation system designed to analyze GitHub repositories, assess code quality, identify potential security issues, and provide structured feedback on student projects.

---

## 1. Project Overview

Traditional learning platforms primarily focus on delivering educational content. PeerGroup takes a different approach by emphasizing collaborative learning, practical project development, peer interaction, and automated project assessment.

The platform brings students, collaboration tools, project submissions, and AI-assisted evaluation together in one ecosystem.

### Our Vision

To create an environment where students do not just learn concepts but apply them, collaborate with others, receive meaningful feedback, and continuously improve their technical abilities.

---

## 2. Key Features

### Collaborative Learning
- Peer-to-peer learning and knowledge sharing.
- Student collaboration and community interaction.
- Project-based learning opportunities.
- A shared environment for student engagement.

### Adaption AI — Intelligent Project Evaluation

Adaption AI is the platform's AI-powered project evaluation component.

It is designed to analyze submitted GitHub repositories and generate structured assessments.

**Core evaluation capabilities:**
- GitHub repository URL processing.
- Source-code discovery and retrieval.
- Code quality assessment.
- Software architecture evaluation.
- Security analysis.
- Documentation assessment.
- Project completeness evaluation.
- Identification of potential issues.
- Structured evaluation reports and recommendations.

**Evaluation Categories**

| Category | Purpose |
|---|---|
| Code Quality | Reviews code structure, readability and maintainability. |
| Architecture | Evaluates organization and architectural decisions. |
| Security | Identifies potential security weaknesses. |
| Documentation | Assesses project documentation. |
| Completeness | Evaluates implementation coverage and project readiness. |

Adaption AI is designed to support three evaluation outcomes:

- `verified`
- `needs_review`
- `flagged`

*Note: Evaluation outcomes are automated assessments and should not be treated as guarantees of correctness or security.*

### Project Management
- Project submissions.
- GitHub repository integration.
- Project evaluation workflow.
- Feedback-oriented project development.

### Authentication and User Management
- User registration and login.
- Email verification.
- User account management.

### Payments and Integrations
- Stripe payment integration.
- Webhook-based payment processing.
- Subscription-related functionality.

---

## 3. Technology Stack

The project uses a modern full-stack development architecture.

| Layer | Technologies |
|---|---|
| Frontend | React and TypeScript |
| Backend | Node.js and TypeScript |
| Server | Express-based server architecture |
| AI Evaluation | Adaption AI |
| Model Serving | Configurable API endpoint, including Modal-compatible inference |
| Repository Integration | GitHub API |
| Payments | Stripe |
| Database | Project-configured database |
| Deployment | Render configuration |

Refer to `package.json` and `.env.example` for the exact dependency and environment configuration.

---

## 4. Adaption AI Architecture

Adaption AI is intended to connect repository analysis with AI-powered assessment.

### Evaluation Workflow

1. A student submits a GitHub repository.
2. The backend processes and validates the repository URL.
3. The evaluator discovers relevant source files.
4. Repository contents are collected for analysis.
5. The AI evaluation service processes the collected code.
6. The system generates structured evaluation results.
7. The results can be used to provide feedback and recommendations.

### Evaluation Pipeline

```text
Student Project Submission
          |
          v
    GitHub Repository
          |
          v
  Repository Processing
          |
          v
    Source Discovery
          |
          v
     Code Analysis
          |
          v
   Adaption AI Inference
          |
          v
  Structured Evaluation
          |
          v
 Feedback & Recommendations
```

### Model Development

The project includes a separate `adaption-model/` development directory for model-related work.

The intended model development direction includes:
- Fine-tuning an open-source language model.
- Adapting the model for software project evaluation.
- Evaluating repository code and architecture.
- Generating structured feedback.
- Deploying inference through a configurable model-serving endpoint.

The model checkpoint and training artifacts are maintained separately from the public application source.

---

## 5. Project Structure

```text
peergroup/
│
├── public/
│   └── assets/
│       └── aistudio/
│
├── src/
│   ├── server/
│   │   └── adaptionVerify.ts
│   │
│   └── ...
│
├── server.ts
├── package.json
├── package-lock.json
├── render.yaml
├── .env.example
├── .gitignore
└── README.md
```

The project also maintains separate model development and training artifacts, which are not necessarily included in the public repository.

---

## 6. Getting Started

### Prerequisites

Before running PeerGroup, ensure that you have:

- Node.js installed.
- npm installed.
- Git installed.
- Access to the required database.
- Required API credentials.
- Environment variables configured.

### Clone the Repository

```bash
git clone https://github.com/Shadow-18-creator/peergroup.git

cd peergroup
```

### Install Dependencies

```bash
npm install
```

### Configure Environment Variables

Create a `.env` file using the provided example:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Configure the required credentials and service endpoints according to `.env.example`.

These may include:
- Database configuration.
- Authentication secrets.
- GitHub API credentials.
- AI inference configuration.
- Stripe credentials.
- Email service configuration.

Never commit your actual `.env` file or private credentials.

### Run the Application

Check `package.json` for the available scripts.

For a project with a development script:

```bash
npm run dev
```

For a production build, use the scripts defined in `package.json`.

---

## 7. Deployment

PeerGroup includes a `render.yaml` deployment configuration.

Deployment requires:
1. Connecting the GitHub repository to the deployment service.
2. Configuring production environment variables.
3. Provisioning the required database and external services.
4. Configuring payment and authentication integrations.
5. Configuring the AI inference endpoint if AI evaluation is enabled.
6. Deploying and testing the application.

The AI model-serving infrastructure can be deployed separately from the main PeerGroup application.

---

## 8. Security Considerations

Security is an important part of a platform handling student accounts, project repositories, and payments.

Important areas include:

- Secure authentication and session management.
- Protected environment variables.
- Proper email verification.
- Stripe webhook signature validation.
- Input validation and API authorization.
- Rate limiting and abuse prevention.
- Secure GitHub repository access.
- Protection against malicious repository content.
- Safe handling of AI-generated evaluation results.

Repository analysis should also treat external source code as untrusted input.

---

## 9. Future Development Roadmap

PeerGroup is designed to evolve into a more comprehensive collaborative learning ecosystem.

Planned development areas include:

- Improved AI-based repository understanding.
- More comprehensive whole-project analysis.
- Better vulnerability detection and validation.
- Custom-trained model integration.
- Evaluation history and comparison.
- More detailed AI-generated reports.
- Improved project verification.
- Enhanced student collaboration.
- Scalable model-serving infrastructure.

---

## 10. Why PeerGroup?

PeerGroup combines collaborative learning with practical project development and AI-assisted assessment.

Instead of limiting students to consuming educational material, it encourages them to build, collaborate, submit, evaluate, and improve.

**The goal is simple: make learning more collaborative, practical, measurable, and intelligent.**

---

## 11. Contributing

Contributions, suggestions, and improvements are welcome.

If you want to contribute:

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Test your implementation.
5. Submit a pull request.

Please ensure that sensitive credentials, model checkpoints, and private configuration files are not committed.

---

## 12. License

A license has not yet been specified. Please check the repository for licensing terms before redistributing or using this project.

---

**PeerGroup — Learn Together. Build Together. Grow Together.**
