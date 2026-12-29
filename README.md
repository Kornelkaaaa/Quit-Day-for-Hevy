# Quit Day for Hevy
Find out which day you quit the gym. Connect Hevy once, and Quit Day shows the day your breaks usually turn long.

An independent companion for Hevy, not affiliated with or endorsed by it.

**Working now:** Hevy sign-in, your result, a sample result without signing in, sharing, your next visit based on your gym’s opening hours, calendar entries, one warning before your quit day by notification or email, and one-tap deletion.
**Planned for the Hevy Labs entry:** a lighter session you approve.

## Run it
Needs Node 22. Run `npm ci`, then `npm start`, and open http://localhost:3000.
To connect Hevy, set `HEVY_CLIENT_ID` and `HEVY_CLIENT_SECRET`, and add `http://localhost:3000/oauth/callback` as a redirect URI. Never commit the secret.
For gym hours, set `GOOGLE_MAPS_KEY` to a key limited to Places API (New). Without it, that part stays hidden.
For email reminders, set `BREVO_API_KEY`, and `CONTACT_EMAIL` to a sender you've verified in Brevo.

## How the day is found
A break is the time between two workouts, rounded to days. Ten days or more counts as long. Your quit day is the first point after which at least 45% of breaks turned long, based on at least five breaks. With fewer than 20 breaks, Quit Day says it can't tell yet. These limits are our choices, not research findings.

Tests: `npm test`
