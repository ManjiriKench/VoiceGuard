# VoiceGuard plan for Goa Buildathon 27 (team The Bug Dealers)

Redrafted 2026-12-28. Status: **draft for approval. No product code written.**

## 1. The rule that changes the plan

Official [FAQ](https://goabuilds.com/faq), "Can I work on an existing project or codebase?":

> No. All code and designs presented for judging must be authored during the official 36-hour build sprint.
> You may use public open-source libraries, APIs, boilerplate starter kits, and design systems, but core
> application logic must be created during the event.

The [Code of Conduct](https://goabuilds.com/coc) adds that existing full-scale apps submitted as fresh builds are
disqualified, and the home page flags a "legacy repository with fake single bulk commit".

**So the existing `frontend/` cannot be presented, and neither can anything we build before 16 January.**
It stays as practice and reference. At the event we start a new repo, write everything there, and commit often.

## 2. Dates

| When (IST) | What |
| --- | --- |
| **31 Dec, 12:59 PM** (just after noon) | PPT submission closes. Aim to submit on 30 Dec |
| Not published | Shortlist announcement |
| 1 to 15 Jan | Preparation |
| 16 Jan, 9:00 AM | Finale starts (offline, Goa) |
| 17 Jan, 1:00 PM | Code freeze (website timeline, marked tentative) |
| 17 Jan, afternoon | 3-minute live demo. Unstop shows the finale ending 4:25 PM |

Plan for **about 28 hours of building**, not 36.

## 3. How we are judged

| Round | Criteria |
| --- | --- |
| PPT (Unstop) | Innovation, Feasibility, Relevance, Impact, Technical Approach |
| Finale (FAQ) | Technical depth 30%, craft and UX 25%, originality 25%, live demo 20% |

The website's home page and terms list slightly different finale weights. All agree on technical depth,
originality, polish and a working live demo ("no slide-only pitches").

## 4. Positioning

Detecting fake voices is not new on its own: Google [launched fake call detection](https://blog.google/security/new-android-security-features-dec-2026/)
in India this month, and companies such as Pindrop, Reality Defender and Resemble sell detectors.

| Pitch | Verdict |
| --- | --- |
| "A deepfake voice detector" | Easy to grasp, weak on Innovation |
| **"A payment safety lock triggered by voice risk" (recommended)** | The detector is one signal. A large payment stays held until verified through a second channel, even if the detector is wrong |

| | [Google fake call detection](https://blog.google/security/android-fake-call-detection/) | VoiceGuard (proposed) |
| --- | --- | --- |
| Method | Silent RCS check with the contact's phone | Analyses the audio, plus what is asked for |
| Covers | Saved contacts, both on Phone by Google, RCS | Any audio that reaches the app (web call, mic, upload) |
| Outcome | Warns the person | Holds the payment until verified |

Prototype limit to state openly: it does not tap phone-network calls. That is roadmap.

## 5. Round 1: the deck (due 31 Dec)

| # | Slide | Content |
| --- | --- | --- |
| 1 | Title | VoiceGuard, The Bug Dealers, members, Open Innovation |
| 2 | Problem Statement | "Your CFO" calls for an urgent ₹15 lakh transfer. 47% of Indians surveyed had experienced an AI voice scam or knew someone who had ([McAfee 2023](https://www.mcafee.com/content/dam/consumer/en-us/resources/cybersecurity/artificial-intelligence/rp-beware-the-artificial-impostor-report.pdf)). ₹22,845 crore reported lost to cyber fraud of all kinds in 2024 ([Lok Sabha Q.432, 2 Dec 2025](https://sansad.in/getFile/lsapps/loksabhaquestions/annex/186/AU432_SwJL90.pdf)) |
| 3 | Proposed Solution | Listen, score, hold the payment, verify, approve, record |
| 4 | Innovation | Payment lock; urgency and secrecy heard in English, Hindi, Marathi; random-phrase challenge; says "not enough evidence" instead of guessing |
| 5 | Target Users and Impact | Finance teams and small businesses that approve payments by phone; bank support desks; families targeted by emergency scams |
| 6 | Tech Stack | React, TypeScript, FastAPI, WebSocket, SQLite, PyTorch, pretrained [NII AntiDeepfake](https://arxiv.org/abs/2506.21090), Silero VAD, faster-whisper |
| 7 | Implementation Plan | The 28-hour table in section 7 |
| 8 | Architecture and limits (extra) | Diagram; replay, unseen generators, language coverage, non-commercial model licence |

Deck rules:

- The ₹22,845 crore figure is checked against the Parliament answer. The McAfee 47% comes from search
  summaries only (the PDF did not load), so open it in a browser before submitting.
- No screenshots of the already built UI. Use a simple diagram.
- No accuracy figures of our own, because we have measured none. Published figures are labelled as published.
- Hindi and Marathi are described as "we will test and report", not "it works".

## 6. 1 to 15 January: prepare without pre-building

| Do | Do not |
| --- | --- |
| Email the organisers (section 9) | Write app code or screen designs to reuse |
| Download model weights and data subsets to the laptop (venue internet and GPUs are not stated) | Copy anything from the current repo |
| Practise with throwaway experiments: load the model, time it, see what speaker replay does | Carry experiment files into the event |
| Record English, Hindi, Marathi clips with written consent | |
| Rehearse the pitch; pack chargers, photo ID, second laptop | |

The model's official loader needs `fairseq`, which is awkward on Windows. Practise the workaround so it can be
redone quickly, and keep a model that loads with standard libraries as a fallback.

## 7. Finale: 28-hour build

Scope is cut to **four screens**: live call, upload, payment hold and verify, audit and metrics.

| Time | Anish: AI, backend | Manjiri: UI | Mayank: security | Priyanka: data, pitch |
| --- | --- | --- | --- | --- |
| Fri 9 AM to 1 PM | Model runs; `/analyze` | App shell, upload screen | Repo, database, login | Test set, evaluation script |
| 1 PM to 7 PM | Live audio streaming | Live call screen | Server-side payment lock | First measurements |
| 7 PM to 1 AM | Speech intent, challenge phrase | Hold and verify screens, call-tab audio | Upload checks, audit trail | Metrics, threat notes |
| 1 AM to 6 AM | Sleep in shifts | Sleep in shifts | Sleep in shifts | Sleep in shifts |
| Sat 6 AM to 1 PM | Integrate, fix, freeze | Polish | Attack our own lock | Demo script, backup recording |
| 1 PM to demo | Rehearse | Rehearse | Rehearse | Rehearse |

**Must work by Friday 9 PM:** a real score from an uploaded file and from live audio, and a held payment that
the server refuses to approve.

**Cut order:** speaker matching (already stretch), challenge phrase, speech intent, call-tab audio.

**Design in from the first commit** (mistakes found in the practice build):

1. The live screen really sends audio, and simulated scores never appear.
2. The server holds sessions, payments and incidents, not the browser.
3. A call's verdict is its highest sustained risk, not the last reading.
4. Payments above a limit need verification whatever the voice score.
5. Login and roles are checked on the server.

Dropped from the earlier plan: fine-tuning, a large multilingual evaluation, ten screens.

## 8. Demo (3 minutes)

1. A teammate speaks live: normal risk.
2. A consented clone of the same teammate asks for ₹15 lakh, urgently and secretly: risk rises.
3. Try to approve: the server refuses. Show the database entry.
4. Challenge phrase, then call-back verification: approval unlocks.
5. Measured results, including where it fails.

## 9. Ask the organisers (<hello@goabuilds.com>)

1. May we bring downloaded open-source model weights, public datasets and our own voice recordings?
2. We built a UI prototype while preparing. We understand it cannot be reused. Please confirm.
3. Are AI coding assistants allowed?
4. Unstop shows the finale ending 4:25 PM and the website shows a 1:00 PM code freeze. Which applies?
5. Will internet access and power be provided?
