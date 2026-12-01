import { fetchCinemanaLatest, fetchCinemanaVideosAs, CinemanaLatestItem } from "./providers/cinemana";
import { getCinemanaAccount, refreshCinemanaLevel } from "./providers/cinemanaAuth";
import { sendCrashReport } from "./crashReporter";

// Settings > Cinemana account > "check": answers "what does the account unlock?" from real data on
// this TV. The same Cinemana requests are made twice, once as an anonymous viewer (level 0, no
// token - what the app has always done) and once with the account (its token and level):
//  1. the newest films/series lists (3 pages each): titles only the account's list has;
//  2. the video files of a few of those titles, and of a few ordinary ones as a control: whether
//     the anonymous request gets no files (or fewer/lower qualities) where the account gets them.
// The summary is shown on screen and a copy goes to our server's log (POST /app/crash-report, kind
// "cinemana_account_check" - Render's log, not the admin panel) with title numbers only - no
// username, no token.

const PAGES = 3;
const SAMPLE = 6;

export interface CheckedTitle {
  nb: string;
  title: string;
  kind: "movie" | "series";
  filesAnonymous?: number;
  filesAccount?: number;
  bestAnonymous?: string;
  bestAccount?: string;
}

export interface AccountCheckResult {
  level: string;
  anonymousCount: number;
  accountCount: number;
  onlyWithAccount: CheckedTitle[];
  // Ordinary titles (in both lists) whose files were compared too.
  control: CheckedTitle[];
  // Titles whose files the anonymous request didn't get (or got fewer of) while the account did.
  filesLocked: number;
  failed?: string;
}

function titleOf(item: CinemanaLatestItem): string {
  return (item.ar_title || item.en_title || item.other_title || "").trim();
}

function bestResolution(files: Array<{ resolution?: string }>): string | undefined {
  const nums = files.map((f) => parseInt(String(f.resolution ?? "").replace(/\D/g, ""), 10)).filter((n) => n > 0);
  return nums.length ? `${Math.max(...nums)}p` : undefined;
}

async function collect(kind: "movie" | "series", anonymous: boolean): Promise<Map<string, CinemanaLatestItem>> {
  const out = new Map<string, CinemanaLatestItem>();
  for (let page = 0; page < PAGES; page++) {
    const items = await fetchCinemanaLatest(kind, page, { anonymous }).catch(() => [] as CinemanaLatestItem[]);
    items.forEach((item) => item.nb != null && out.set(String(item.nb), item));
    if (!items.length) break;
  }
  return out;
}

async function compareFiles(t: CheckedTitle): Promise<CheckedTitle> {
  const [anon, acc] = await Promise.all([
    fetchCinemanaVideosAs(t.nb, true).catch(() => []),
    fetchCinemanaVideosAs(t.nb, false).catch(() => []),
  ]);
  return { ...t, filesAnonymous: anon.length, filesAccount: acc.length, bestAnonymous: bestResolution(anon), bestAccount: bestResolution(acc) };
}

export async function runCinemanaAccountCheck(lang: string): Promise<AccountCheckResult> {
  const account = await getCinemanaAccount();
  if (!account) return { level: "0", anonymousCount: 0, accountCount: 0, onlyWithAccount: [], control: [], filesLocked: 0, failed: "not signed in" };
  const level = (await refreshCinemanaLevel(lang)) ?? account.level;

  const kinds: Array<"movie" | "series"> = ["movie", "series"];
  const lists = await Promise.all(kinds.flatMap((kind) => [collect(kind, true), collect(kind, false)]));
  const onlyWithAccount: CheckedTitle[] = [];
  const control: CheckedTitle[] = [];
  let anonymousCount = 0;
  let accountCount = 0;
  kinds.forEach((kind, i) => {
    const anon = lists[i * 2];
    const acc = lists[i * 2 + 1];
    anonymousCount += anon.size;
    accountCount += acc.size;
    acc.forEach((item, nb) => {
      if (!anon.has(nb)) onlyWithAccount.push({ nb, title: titleOf(item), kind });
      else if (kind === "movie" && control.length < SAMPLE) control.push({ nb, title: titleOf(item), kind });
    });
  });
  if (!anonymousCount && !accountCount) {
    return { level, anonymousCount, accountCount, onlyWithAccount, control, filesLocked: 0, failed: "Cinemana did not answer" };
  }

  // Series' files belong to their episodes, so only films are compared file by file.
  const lockedSample = onlyWithAccount.filter((t) => t.kind === "movie").slice(0, SAMPLE);
  const [checkedLocked, checkedControl] = await Promise.all([Promise.all(lockedSample.map(compareFiles)), Promise.all(control.map(compareFiles))]);
  const checked = new Map([...checkedLocked, ...checkedControl].map((t) => [t.nb, t]));
  const merged = onlyWithAccount.map((t) => checked.get(t.nb) ?? t);
  const filesLocked = [...checked.values()].filter((t) => (t.filesAccount ?? 0) > (t.filesAnonymous ?? 0)).length;

  const result: AccountCheckResult = { level, anonymousCount, accountCount, onlyWithAccount: merged, control: checkedControl, filesLocked };
  sendCrashReport({
    kind: "cinemana_account_check",
    message: `level=${level} anon=${anonymousCount} account=${accountCount} onlyWithAccount=${merged.length} filesLocked=${filesLocked}`,
    detail: JSON.stringify({ onlyWithAccount: merged.slice(0, 40), control: checkedControl }),
  });
  return result;
}
