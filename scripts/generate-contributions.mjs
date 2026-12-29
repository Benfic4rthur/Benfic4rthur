import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const token = process.env.GITHUB_TOKEN;
const login = process.env.GITHUB_USER || 'Benfic4rthur';

if (!token) throw new Error('GITHUB_TOKEN is required');

const query = `
  query($login: String!) {
    user(login: $login) {
      repositories(privacy: PUBLIC, ownerAffiliations: [OWNER]) { totalCount }
      followers { totalCount }
      starredRepositories { totalCount }
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              contributionCount
              contributionLevel
              date
              weekday
            }
          }
        }
      }
    }
  }
`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'github-contribution-grid-generator',
  },
  body: JSON.stringify({ query, variables: { login } }),
});

if (!response.ok) {
  throw new Error(`GitHub GraphQL returned ${response.status}: ${await response.text()}`);
}

const payload = await response.json();
if (payload.errors?.length) throw new Error(JSON.stringify(payload.errors));

const calendar = payload?.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) throw new Error('Contribution calendar not found');

const escapeXml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

const number = new Intl.NumberFormat('en-US');
const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const weeks = (calendar.weeks || []).slice(-53);
const days = weeks.flatMap((week) => week.contributionDays || []);
const activeDays = days.filter((day) => Number(day.contributionCount || 0) > 0).length;
const peakDay = days.reduce((best, day) => (
  Number(day.contributionCount || 0) > Number(best?.contributionCount || 0) ? day : best
), days[0] || { contributionCount: 0, date: '' });
const latestDay = days.at(-1) || { contributionCount: 0, date: '' };

const width = 1000;
const height = 330;
const cell = 14;
const left = 58;
const right = 30;
const top = 160;
const step = (width - left - right - cell) / Math.max(1, weeks.length - 1);

const levelColor = {
  NONE: '#161b22',
  FIRST_QUARTILE: '#0e4429',
  SECOND_QUARTILE: '#006d32',
  THIRD_QUARTILE: '#26a641',
  FOURTH_QUARTILE: '#39d353',
};

const cells = [];
for (let x = 0; x < weeks.length; x += 1) {
  for (const day of weeks[x].contributionDays || []) {
    const y = Number(day.weekday ?? 0);
    const px = left + x * step;
    const py = top + y * step;
    const count = Number(day.contributionCount || 0);
    const fill = levelColor[day.contributionLevel] || levelColor.NONE;
    const title = `${count} contribution${count === 1 ? '' : 's'} on ${day.date}`;

    cells.push(`<g>
  <title>${escapeXml(title)}</title>
  <rect x="${px}" y="${py}" width="${cell}" height="${cell}" rx="2" fill="${fill}" stroke="#080e18" stroke-width=".6">
    <animate attributeName="opacity" from="0" to="1" dur=".45s" begin="${(x * 0.012 + y * 0.008).toFixed(3)}s" fill="freeze" />
  </rect>
</g>`);
  }
}

const monthLabels = [];
let previousMonth = '';
let lastMonthX = -Infinity;
for (let x = 0; x < weeks.length; x += 1) {
  const first = weeks[x]?.contributionDays?.[0];
  if (!first?.date) continue;
  const monthKey = first.date.slice(0, 7);
  if (monthKey === previousMonth) continue;
  previousMonth = monthKey;
  if (x === 0 && Number(first.date.slice(8)) > 21) continue;

  const date = new Date(`${first.date}T00:00:00Z`);
  const label = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  if (left + x * step - lastMonthX < 36) continue;
  lastMonthX = left + x * step;
  monthLabels.push(`<text x="${left + x * step}" y="${top - 8}" class="axis">${label}</text>`);
}

const totalLabel = number.format(calendar.totalContributions);
const peakLabel = number.format(Number(peakDay.contributionCount || 0));
const latestLabel = number.format(Number(latestDay.contributionCount || 0));
const peakDate = peakDay.date ? shortDate.format(new Date(`${peakDay.date}T00:00:00Z`)) : '—';
const latestDate = latestDay.date ? shortDate.format(new Date(`${latestDay.date}T00:00:00Z`)) : '—';

const legendX = width - 190;
const legendY = height - 20;
const legendColors = [
  levelColor.NONE,
  levelColor.FIRST_QUARTILE,
  levelColor.SECOND_QUARTILE,
  levelColor.THIRD_QUARTILE,
  levelColor.FOURTH_QUARTILE,
];
const legendSquares = legendColors.map((fill, index) =>
  `<rect x="${legendX + 34 + index * 15}" y="${legendY - 9}" width="10" height="10" rx="2" fill="${fill}"/>`
).join('\n');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="GitHub contribution activity for ${escapeXml(login)}">
<defs>
  <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#39d353"/>
    <stop offset=".55" stop-color="#58a6ff"/>
    <stop offset="1" stop-color="#a371f7"/>
  </linearGradient>
</defs>
<style>
  .bg { fill:#080e18; stroke:#344159; }
  .title { fill:#f1f5f9; font:700 23px -apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif; }
  .subtitle { fill:#b3c0d4; font:14px -apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif; }
  .statValue { fill:#f1f5f9; font:700 26px -apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif; }
  .statLabel { fill:#a1b2c8; font:11px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; letter-spacing:.55px; }
  .axis { fill:#a1b2c8; font:12px -apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif; }
  .live { fill:#7ee787; font:700 10px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; letter-spacing:.7px; }
</style>

<rect class="bg" x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="14"/>
<rect x="20" y="18" width="112" height="3" rx="2" fill="url(#accent)"/>
<text x="20" y="45" class="title">Contribution activity</text>
<text x="20" y="68" class="subtitle">Daily activity across the last 12 months</text>

<circle cx="${width - 145}" cy="27" r="4" fill="#39d353">
  <animate attributeName="opacity" values="1;.35;1" dur="1.8s" repeatCount="indefinite"/>
</circle>
<text x="${width - 133}" y="30" class="live">UPDATED DAILY</text>

<g transform="translate(20 85)">
  <text x="0" y="24" class="statValue">${escapeXml(totalLabel)}</text>
  <text x="0" y="43" class="statLabel">12 MONTH TOTAL</text>

  <text x="248" y="24" class="statValue">${activeDays}</text>
  <text x="248" y="43" class="statLabel">ACTIVE DAYS</text>

  <text x="485" y="24" class="statValue">${escapeXml(peakLabel)}</text>
  <text x="485" y="43" class="statLabel">PEAK · ${escapeXml(peakDate)}</text>

  <text x="735" y="24" class="statValue">${escapeXml(latestLabel)}</text>
  <text x="735" y="43" class="statLabel">LATEST · ${escapeXml(latestDate)}</text>
</g>

${monthLabels.join('\n')}

<text x="20" y="${top + step + 11}" class="axis">Mon</text>
<text x="20" y="${top + step * 3 + 11}" class="axis">Wed</text>
<text x="20" y="${top + step * 5 + 11}" class="axis">Fri</text>

${cells.join('\n')}

<text x="${legendX}" y="${legendY}" class="axis">Less</text>
${legendSquares}
<text x="${legendX + 119}" y="${legendY}" class="axis">More</text>

<text x="20" y="${height - 18}" class="axis">Each square = 1 day · color intensity = contribution volume</text>
</svg>
`;

const output = path.resolve('assets/contributions-grid-v6.svg');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, svg, 'utf8');

const user = payload.data.user;
const statValues = [
  ['PUBLIC REPOSITORIES', user.repositories?.totalCount],
  ['FOLLOWERS', user.followers?.totalCount],
  ['STARRED REPOSITORIES', user.starredRepositories?.totalCount],
  ['CONTRIBUTIONS / YEAR', calendar.totalContributions],
];
if (statValues.some(([, value]) => !Number.isInteger(value) || value < 0)) {
  throw new Error('GitHub profile statistics are incomplete');
}
const statColors = ['#a78bfa', '#38bdf8', '#34d399', '#fbbf24'];
const statsSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="106" viewBox="0 0 1000 106" role="img" aria-label="GitHub profile statistics">
<defs><linearGradient id="panel" x2="1" y2="1"><stop stop-color="#121b2c"/><stop offset="1" stop-color="#080e18"/></linearGradient></defs>
<g font-family="system-ui,Segoe UI,Arial,sans-serif">
${statValues.map(([label, value], i) => `<g transform="translate(${i * 253} 1)"><rect width="240" height="104" rx="12" fill="url(#panel)" stroke="${statColors[i]}" stroke-opacity=".6"/><rect x="16" y="19" width="4" height="34" rx="2" fill="${statColors[i]}"/><text x="31" y="49" font-size="30" font-weight="750" fill="#f1f5f9">${number.format(value)}</text><text x="16" y="79" font-size="12" font-weight="650" fill="#b7c6dc">${label}</text></g>`).join('\n')}
</g></svg>\n`;
fs.writeFileSync('assets/profile-stats.svg', statsSvg, 'utf8');

const readmePath = path.resolve('README.md');
if (fs.existsSync(readmePath)) {
  let readme = fs.readFileSync(readmePath, 'utf8');
  const updated = readme
    .replace(/(\.\/assets\/contributions-grid-v6\.svg)(?:\?v=[^" ]+)?/g, '$1?v=' + createHash('sha256').update(svg).digest('hex').slice(0, 12))
    .replace(/(\.\/assets\/profile-stats\.svg)(?:\?v=[^" ]+)?/g, '$1?v=' + createHash('sha256').update(statsSvg).digest('hex').slice(0, 12));
  if (updated !== readme) fs.writeFileSync(readmePath, updated, 'utf8');
}
console.log(`Generated ${output} with ${calendar.totalContributions} contributions.`);
