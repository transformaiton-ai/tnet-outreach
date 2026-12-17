# TNet Outreach with ALO

A desktop workspace from Transformaiton for prospect research, editable outreach drafts and follow-ups. This is the **0.4.4 pilot**. The first campaign contains fictional businesses. No live worker, mailbox, model account or paid service starts on install.

[Download the 57-second narrated demo (MP4)](https://github.com/transformaiton-ai/tnet-outreach/raw/refs/heads/main/media/demo.mp4) · [Preview a local search](media/preview.gif) · [Watch ALO draft a message](media/alo.gif)

## Install

In Claude Code or Codex with access to your own desktop, enter

```text
Setup github.com/transformaiton-ai/tnet-outreach
```

A setup request is a prompt to a coding assistant. To install directly from the [source ZIP](https://github.com/transformaiton-ai/tnet-outreach/archive/refs/heads/main.zip), extract the entire folder. On Windows 10 or 11 double-click **Setup-Windows.cmd**. On macOS or Linux run `bash install.sh` in the extracted directory. The installer uses the shared TNet Electron runtime with a checksum check on first download. The first run needs internet access. No admin rights or npm install are needed.

## First run and replay

ALO’s interactive five-step tour opens the first time you launch 0.4.0, including upgrades. Practice finding leads, reviewing a source, drafting with ALO, checking a draft before approval and setting a Pipeline reminder. Use **Skip tour** or Escape to dismiss. Reopen it from **Take a tour**, **Help** or by asking ALO for a tour. The practice example has its own temporary state. It sends no messages and makes no changes to your prospects.

## Try the California clinic search

Choose **Try the real search** at the end of the tour. You can also type “Find clinics within 20 miles of Orange County, CA” in ALO, or choose **Prospects → Find leads → Clinics**.

1. Choose **Check location** and confirm the California clinic directory. Select **20 miles** for distance from the county’s Census reference point, or **All of Orange County** for a county-only list. A circle can cross county lines.
2. Choose **Find clinics**. The default view groups by office number, with the closest match first. Use **All locations** for shared numbers and sites without a number. Filter by specialty, city or ZIP. Check individual records or choose **Select first 5**.
3. Check where the selection will be saved. A search from the example campaign opens a new real campaign. With an existing campaign you can choose another destination. Add your selections, then complete your campaign brief or close it to continue later.
4. Confirm current details, the public-facing name and the best contact at each clinic. The directory provides office numbers when available. It makes no claim of buyer interest, email validity or permission to contact anyone.

![ALO searches the offline California clinic directory and saves five locations to a campaign](media/preview.gif)

## Try it in five minutes

1. Open **Prospects** and choose an example. Ask ALO to **Write a draft**, **Make it shorter** and **Follow up tomorrow**. Try undo and edit a sentence yourself.
2. Choose **New campaign**. Describe who you are, what you do and the question you would actually like a customer to answer. The offer follows “We” in the email template.
3. Use **Find leads** for a one-off local search. For a concrete example, select **US healthcare registry → Dentists**, enter **Fountain Valley** and **CA** and select **Search registry**. Use **Clear selection** and pick a few. Registry data can include multiple legal entities for one practice. Check the current trading name, website and intended contact before making a decision.
4. Open the source. Add one specific observation in **Edit details**. ALO ranks research readiness using evidence, sources, contact names and email status. Listing in a directory says nothing about interest. When there is only a phone number, try **Call script**.
5. Review drafts and log follow-ups, replies, meetings, won business and value in **Pipeline**. Local stages are manual. For a pilot, compare qualified replies, attended meetings and won revenue per 100 distinct businesses contacted. Keep a record of opt-outs and bounces. Establish a baseline before increasing volume.

**Import** accepts CSV or tab-delimited text with a header, up to 5,000 rows and 5 MB per file. Suggested columns are Company, Contact, Title, Email, Website, City, Phone, Source, Evidence and Notes. Import previews check duplicates within a campaign. Export covers filtered rows, including local drafts and stages. Reimported email status always starts unchecked. Export excludes blocked contacts and is not a backup of opt-outs, settings, history or review queue state.

<details>
<summary>Watch ALO shorten a draft and set a reminder in the example campaign</summary>

![Reviewing the draft for a fictional practice and adding a follow-up to Pipeline](media/alo.gif)

</details>

## Emails tab

The desktop **Emails** tab has three tools that work from your computer. While any of them runs, a progress bar and live counter show how far it has got — against your result limit when you set one, or against the page/site limit when the limit is `0`. If the counter does not go up for 5 minutes, a warning banner appears suggesting you stop the run; it clears by itself when new results arrive.

### Emails & phones

Enter a keyword such as `realtors`, `dentist` or `accountant`, add one city, ZIP or state per line, and choose DuckDuckGo, Bing or Google. You can also paste website URLs as starting points. ALO opens search-result pages and reads their HTML source for `mailto:` and `tel:` links, JSON fields such as `emailAddress`, `businessEmail`, `cellPhoneNumber` and `businessPhoneNumber`, and other published addresses. When explicit addresses reveal a business domain, it scans the same page for every address at that domain, then checks known providers such as Gmail, Yahoo and Outlook. Results are deduplicated and stream into a live counter and list.

ALO also follows likely contact, agents, offices, team, directory and sitemap links. When a directory URL contains a state/city pattern such as `/city/ny/plattsburgh-town/agents`, it generates the matching pages for your chosen cities and states. Set a result limit, or leave it at `0` to run until you press **STOP**; the page limit still bounds the crawl. When collection finishes or stops, export the results to CSV or choose **Save as list** to create a campaign for Drafts and Pipeline.

Google often blocks automated search quickly. If that happens, TNet says so plainly and you can switch to DuckDuckGo or Bing. Requests use a normal browser user-agent, at most four at a time, with a small delay between requests to the same host, a roughly 15-second page timeout, and pages over 3 MB skipped. Published does not mean verified or permission to contact someone; check the source and use verification and opt-out controls before outreach.

### From websites

Paste a list of websites — separated by commas or new lines — or upload a CSV list, and ALO captures every published email and phone number on those websites. It stays on the sites you provide. For each one it reads `robots.txt` and the sitemaps the site publishes to map the whole directory, then crawls agents, offices, team, locations and contact pages in every city and state the site lists. When profile URLs follow a pattern such as `/ca/san-diego/agents/jane-doe/aid-…`, ALO also opens the matching city directory page (`/city/ca/san-diego/agents`), which carries many contacts at once. Property-listing sitemaps and listing-pattern pages (such as `/homes-for-sale/…`, `…/home-details/{address}/{id}` and `…-real-estate/condos` routes) and address-like pages (such as `…/{house-number}-{street}`) are skipped so homes for sale do not flood the queue, while city/area pages (such as `…-real-estate/` and `…-real-estate/agents`) and agent, office, team, directory, contact and about pages still crawl — directory pages always crawl first. The waiting queue is capped (120,000 pages total, lowest priority dropped first), and if 500 pages in a row produce no new contacts ALO drops the low-priority queue and skips ahead to directory pages.

One large directory website can produce thousands of contacts and take a long time to crawl completely. Set a result limit or a page limit, or leave the result limit at `0` and press **STOP** when you have enough; results stream into the live counter and list either way, and you can export CSV or **Save as list** at any point. The same pacing applies: at most four requests at a time, a small delay between requests to the same host, a roughly 15-second page timeout, and pages over 3 MB skipped (sitemap files up to 12 MB). Published does not mean verified or permission to contact someone.

### Contact pages

Save your name, email, phone and message. **GO** stays disabled until all four are filled. Using the same keyword, locations, engine, limit and optional seed URLs, ALO looks for each site's `/contact`, `/contact-us` or `/contactus` page, then follows contact links from the homepage. It fills name, email, phone and message fields, preserves hidden fields, and submits the form as a browser would. The live log counts sent, skipped and failed sites with reasons. Forms with no message box, a CAPTCHA, or a required choice ALO cannot safely fill are skipped. A site is counted as sent only after a 2xx or redirect response; that confirms the form accepted the submission, not that a person has read it.

## Connect the engine

**Connections → Install engine** creates a separate Python environment with the [pinned Sellbird source](https://github.com/ethanplusai/sellbird/tree/b9787e43dd06f75fb000b42aab8cd611fd93abb4) and its Python dependencies. Use Python 3.11 or newer with venv and pip available on PATH. Dependency downloads use GitHub and PyPI. The desktop workspace also works without Python.

- **Open Sellbird** opens the local dashboard in your browser using a short-lived, single-use sign-in code. It starts a local dashboard service if needed. Treat dashboard links as private. **Owner dashboard** asks for confirmation and opens a separate owner window for permissions, resuming and other owner controls.
- Set up your business, ideal customer, sending domain, mailbox, signature, opt-out handling, exclusions and usage limits there. Check local rules and each provider’s terms before using your contacts. Start with an address you control.
- **Guided mode** uses local commands and templates. **AI chat** and **Ask ALO to rewrite** use Sellbird’s configured model and its usage check. This version uses Claude Code or the compatible Codex CLI 0.159.3 on supported systems. On Windows use Claude for model requests. Sign in to the provider first. Questions may include recent chat, the selected company, evidence, draft and campaign brief. Use business information only. Do not include patient information, credentials or other sensitive text.
- **Read website** checks the public site and up to three linked pages. Inspect the sources before accepting an address and person. **Verify address** and the second check at queue time may use provider credits. Uncertain, risky and invalid results stay out of TNet’s queue.
- **Send to review** adds one pending first email using Sellbird’s native Gmail, Microsoft or SMTP flow. It requires configured native mail, verification and approval mode. Approve, edit or reject that copy in the Sellbird outbox. TNet edits after handoff do not alter a queued copy. Use Sellbird for sequences, replies, connected inboxes, inbound forms, social drafts, scheduling, signals, integrations and reporting. **Load people** previews eligible new prospects among the latest 200. It does not synchronize an entire database or the local deal stages.
- **Start live worker** is a separate, explicit action. It can deliver already approved messages, run other configured channels, process replies and consume credits for the whole Sellbird workspace. Do not use it while just testing the interface. The app requests worker shutdown on normal exit. Use **Pause sending** to pause native email, then review the owner dashboard. Third-party campaigns, independently launched workers and external services have their own controls. Closing a window does not retract a sent message.
- **Do not contact** blocks an email across your local campaigns. With Sellbird installed it also attempts to add that address to the engine suppression list. With no address the block applies only to that record. Review existing queues and external providers separately. Never treat an email verification as permission to contact a recipient.

## Data and limitations

The workspace is a local JSON file under `~/.tnet-outreach` (Windows user profile on Windows). Back up that folder while the app and services are stopped. Protect the device and backup. The app does not add encryption to the workspace file. The default Sellbird home is the `sellbird` subfolder. Override only if needed with `SELLBIRD_HOME`. `TNET_OUTREACH_DATA` selects an alternative data root. Do not point the pilot at an active production workspace.

California location lookup works offline for exact named places and counties with a California state suffix. The bundled clinic directory uses the California Department of Public Health [Licensed and Certified Healthcare Facility Listing](https://publish.data.ca.gov/dataset/licensed-and-certified-healthcare-facility-listing) as of November 30, 2026 and the [US Census Bureau 2026 Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html). California clinic searches default to the directory. This is a dated subset of public licensing records. Facilities missing from it may still be operating. See NOTICE for attribution. Use `python scripts/refresh_directory.py new-cache-folder` with a fresh cache folder to regenerate the data from the published sources and rerun the tests before releasing.

Outside the local directory, map searches send the selected place and area to Nominatim and Overpass for [OpenStreetMap contributor data](https://www.openstreetmap.org/copyright) under ODbL. Use occasional individual searches only. Public instances can be slow or offline. For high volume use a suitable provider through Sellbird. Healthcare search sends city, state and practice type to the [CMS NPI Registry](https://npiregistry.cms.hhs.gov/api-page) and shows up to 80 active organization matches. Neither source guarantees coverage, freshness, permission or buying interest.

This pilot integrates the original dashboard and CLI. Some workflows still use Sellbird’s own interface, provider credentials, subscriptions, platform support or external infrastructure. There is no claim of full workflow testing, commercial readiness or lead conversion. This version has no shared team database. Use **Help** for setup and source information. The portfolio page follows pilot review.

## Maintenance and development

**Update to latest** checks this repository for a newer desktop release. Stop the live worker first. Re-running the installer also updates the desktop files and preserves the workspace. On Windows run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\install.ps1 -Uninstall` or on macOS / Linux run `bash install.sh --uninstall` to remove the app and shortcut. Workspace data, the optional engine, dashboard service and shared runtime are separate.

For advanced commands use the installed **sellbird** launcher in `~/.tnet-outreach/engines/b9787e43dd06f75fb000b42aab8cd611fd93abb4/bin` (Windows uses **Scripts**). Set `SELLBIRD_HOME` to your TNet Sellbird folder first. Consult the [upstream instructions](https://github.com/ethanplusai/sellbird/blob/b9787e43dd06f75fb000b42aab8cd611fd93abb4/README.md) for supported commands. Do not run a second worker on the same home.

If engine setup fails, verify that Python is on PATH, that the Python venv module is installed, that GitHub and PyPI are reachable, and that there is room for dependencies. Retry from Connections. On Windows, when a restricted environment cannot start a desktop application, open the installed shortcut from your own Windows desktop. Keep credentials out of issue reports.

Use Node 22 or later for `node --test tests/core.test.cjs tests/harvest.test.cjs`. With Playwright and Chrome available, run `node tests/ui.cjs` and `node tests/guided.cjs` or set CHROME_BIN to a Chromium executable. The second test simulates both map providers being unavailable and checks desktop and narrow layouts. Run `python -B tests/bridge_test.py -v` with the engine interpreter. Tests use a temporary Sellbird database and simulated provider responses. They send no mail.

## Credits and source

TNet Outreach is distributed under [AGPL-3.0-only](LICENSE). See [NOTICE](NOTICE) for attribution, including Sellbird and the earlier Harvey code. TNet and ALO branding are by Transformaiton. The bundled fonts have licenses under app. The unmodified Sellbird engine is fetched separately at the pinned revision.
