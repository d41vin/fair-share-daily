# Fair Share — Submission Runbook

Kept in-repo so any session can pick up submission prep. The user drives the final Devpost submit.

## Hard rules
- **Do not run `devvit publish`.** Upload privately (`npx devvit upload`), install on the demo subreddit.
- Judges must be able to open the demo post: demo subreddit **public with < 200 members** is the friction-free option (or install `dr-admin-approve` if private).
- App listing link + demo post link are required on Devpost.

## Checklist
- [ ] Build green: `npm run build`, `npm test`, `npm run typecheck`
- [ ] `devvit playtest` verified on desktop + mobile Reddit app
- [ ] Demo subreddit exists (public, < 200 members) with the app installed
- [ ] Demo seeder run: 5 daily posts + 2 UGC posts + heatmaps + sample leaderboard
- [ ] Today's post pinned; one real playthrough + shared score comment from the user's account
- [ ] `README.md` accurate
- [ ] Optional < 60s screen-capture video
- [ ] App listing URL: `https://developers.reddit.com/apps/fair-share-daily`
- [ ] Demo post URL captured
- [ ] Optional Developer Platform feedback survey (Feedback Award)
- [ ] Devpost submission completed

## Known unknowns
- Devvit app registration/creation flow for this project name (CLI may prompt in browser).
- Demo subreddit name and moderation rights (user-owned).
