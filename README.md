# VirtualTwin: the website of Sai Krishna Jella

My portfolio, with an AI twin you can ask about my work.

**Live site: [contactkrishnaworks.com](https://contactkrishnaworks.com)**

![Most people use AI to write emails. I use it to ship software.](social.png)

## What's on it

- **[Home](https://contactkrishnaworks.com/):** who I am and what I've built
- **[Hire me](https://contactkrishnaworks.com/hire/):** my experience, skills and a CV to download
- **VirtualKrishna:** an AI version of me that answers questions, using only the facts from my LinkedIn profile

## How it works

| Part | What it uses |
|---|---|
| Pages | Plain HTML, CSS and JavaScript. No framework. |
| Hosting | Cloudflare Workers with static assets |
| AI twin | Google Gemini, called from the server |
| Tests | Node's built-in test runner |

The twin is built to be careful:

- The Gemini key is a Cloudflare secret. It never reaches the browser or this repo.
- Other websites can't use the chat, and there is a limit per visitor.
- The site doesn't store or log what visitors write. Questions go to Google Gemini to be answered.
- It says it is an AI, never quotes prices, and points to email when it doesn't know.

## What's where

```
index.html, style.css, chat.js   the home page and the chat
hire/                            the Hire me page and CV
worker/src/index.js              the server: pages, chat and a contact form (not used yet)
worker/src/facts.js              everything the AI twin knows
worker/test/                     the tests
worker/prepare.mjs               collects the pages for Cloudflare
```

## Run it yourself

You need [Node.js](https://nodejs.org) 22.19 or later and a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

```bash
git clone https://github.com/thevirtualkrishnaaa/virtualtwin.git
cd virtualtwin/worker
npm install
```

Create a file called `.dev.vars` in the `worker` folder with this line (git ignores it):

```
GEMINI_API_KEY=your-key-here
```

Then:

```bash
npm test
npm run dev
```

`npm run deploy` runs the tests, collects the pages and publishes to Cloudflare. To publish your own version, change the name, email addresses and facts first, and add your key with `npx wrangler secret put GEMINI_API_KEY`.

## Contact

[contactkrishnaworks@gmail.com](mailto:contactkrishnaworks@gmail.com) · [LinkedIn](https://www.linkedin.com/in/saikrishnajella09)
