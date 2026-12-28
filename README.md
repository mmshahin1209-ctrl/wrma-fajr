# Ahl Al Fajr: WRMA's Fajr competition

Three pages, one small server and one database. It runs on Cloudflare.

| Page | Who it's for |
| --- | --- |
| `/` | Phones: sign up, check in, see the leaderboard |
| `/tv` | The masjid TVs |
| `/admin` | Whoever runs the competition |

## Put it online

You need two free accounts: [GitHub](https://github.com) and [Cloudflare](https://dash.cloudflare.com/sign-up). Use a WRMA email for Cloudflare if you can, so the masjid keeps it.

### The easy way (no terminal, works on a phone)

1. Put this folder in a **public** GitHub repository called `wrma-fajr`. It holds no passwords or keys, so that's safe.
2. Open this link, with your GitHub name in it: `https://deploy.workers.cloudflare.com/?url=https://github.com/mmshahin1209-ctrl/wrma-fajr`
3. Cloudflare asks for two secrets. Type them yourself and save both in a password manager:
   - **PEPPER**: at least 32 random letters and numbers. It protects PINs and phone numbers. If it changes later, nobody can sign in with their old PIN.
   - **ADMIN_PASSWORD**: at least 14 characters, and not one you use anywhere else.
4. Press deploy. Cloudflare makes the database and gives you the address.

Until both secrets are set, the site refuses every request.

### With a terminal

```
npm install
npx wrangler login
npx wrangler d1 create wrma-fajr
```

Paste the `database_id` it prints over the zeros in `wrangler.toml`, then:

```
npx wrangler deploy
npx wrangler secret put PEPPER
npx wrangler secret put ADMIN_PASSWORD
```

## First time setup

1. Open `/admin` and sign in.
2. Press **Use WRMA's times**. You should see the next few Fajr iqamahs. If they don't load, type them in.
3. On each TV, open `/tv`. It shows a 6-character code. Type that code in the admin page, name the TV, and choose brothers, sisters or both.
4. Click once on the TV page to make it full screen.

Do a trial run one morning before you announce it. To do that, set `SEASON_START` in `wrangler.toml` to that day and run `npx wrangler deploy`. Remove the test people in `/admin` afterwards, then set the date back.

A TV needs a web browser from about 2021 or later. If a TV's own browser struggles, plug in a laptop or a streaming stick.

## Check-in times

The server reads WRMA's Fajr iqamah from Masjidal every hour. Everything moves with it.

- Opens at 7:00 AM (11 points). If iqamah moves earlier than 7:30, it opens 30 minutes before iqamah instead
- Closes at iqamah, while everyone prays
- Opens again 8 minutes after iqamah, for 10 minutes (10 points)

The rest of the day there is no code, and the server refuses check-ins even if someone types a real one. Prayer times that don't fall between the start of Fajr and sunrise are ignored.

To change the minutes or points, edit `RULES` at the top of `public/core.js`. To change the dates, edit `wrangler.toml`. Then run `npx wrangler deploy`. Ramadan is expected on Feb 8, 2027, so the last day is set to Feb 7. Move it if the moon says otherwise.

## How it's protected

**Keys and passwords**
- No page that a phone or TV downloads has a key or password in it. They live only in Cloudflare's secret storage.
- The prayer-time feed is public and needs no key.

**People's details**
- Phone numbers are encrypted and PINs are scrambled, using a key that isn't in the database. Someone who stole the whole database couldn't read them. They would see first names with one initial, groups and check-ins.
- Someone who signs up from home sees nobody's name. The board opens after your first check-in at the masjid.
- Anyone can choose to be anonymous, at sign-up or later. The board and TVs then say "Anonymous". Admins still see the real name and number, and the sign-up form says so.
- Only an admin can look up a phone number, one at a time, and each lookup is written in Recent activity.
- 12 and under need a parent's yes. Anyone can delete their own account.

**Codes**
- Codes are made and checked on the server, and change every 2 minutes. The last one gets 30 seconds of grace.
- Only TVs an admin connected can show a code.
- Without a wifi check, someone at Fajr could text the code to a friend at home, who has up to two and a half minutes to use it. If a name shows up that wasn't there, take it off in `/admin`.
- If WRMA ever gets wifi for everyone, turn on **Masjid wifi only** in `/admin` under TVs. Then phones must be on the same connection as a TV, and a texted code is useless.

**Guessing**
- 6 wrong codes locks you out for 10 minutes.
- 5 wrong PINs locks a number for 15 minutes, and 15 locks it for the day.
- 5 wrong admin passwords locks that connection for 15 minutes.

What it can't stop: someone giving a friend their phone or PIN to check in for them. If a name shows up that wasn't there, take it off in `/admin`.

## After the competition

Write down the winners. Then go to the bottom of `/admin`, type the password again, and press **Erase everyone's details**. The button only shows before the competition starts and after it ends.

## Try it on your own computer

```
npm install
cp test/dev.vars .dev.vars
npm run dev
```

Open http://localhost:8787. With that running, `npm test` in a second window tries 44 checks, including cheating and breaking in. Use a fresh database each time you run it (delete the `.wrangler` folder).

`demo/` is the practice version with made-up names. It never touches the real server.
