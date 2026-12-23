(() => {
  "use strict";
  const API_BASE = "https://steemgames.do2earn.workers.dev";
  const SITE_BASE = "https://steemgames.do2earn.dev";
  const $ = id => document.getElementById(id);
  const createBtn = $("createReportBtn");
  const platformCreateBtn = $("createPlatformReportBtn");
  const editor = $("reportHtmlEditor");
  const progressWrap = $("reportProgressWrap");
  const progressBar = $("reportProgress");
  const progressPercent = $("reportProgressPercent");
  const progressLabel = $("reportProgressLabel");
  const reportStatus = $("createReportStatus");
  const titleBox = $("reportTitleBox");
  const tagsBox = $("reportTagsBox");
  const copyBtn = $("copyEditorBtn");
  const previewBtn = $("previewHtmlBtn");
  const sizeMeter = $("reportSizeMeter");
  const optimizeBtn = $("optimizeReportBtn");
  const TARGET_BYTES = 58 * 1024;
  const MAX_BYTES = 64 * 1024;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
  const cleanTag = value => String(value || "").trim().replace(/^#+/, "").toLowerCase();
  const accountName = value => {
    let name = String(value || "").trim().replace(/^@+/, "");
    return /^[a-z][a-z0-9.-]{1,14}[a-z0-9]$/i.test(name) ? name.toLowerCase() : "";
  };
  const fmt = value => Math.round(Number(value) || 0).toLocaleString("en-US");
  const todayUTC = () => new Date().toISOString().slice(0, 10);
  const randomItem = list => list[Math.floor(Math.random() * list.length)];
  const LANGUAGE_NAMES = {en:"English",uk:"Ukrainian",bn:"Bengali",es:"Spanish",ko:"Korean","zh-CN":"Simplified Chinese"};
  const reportLanguage = $("reportLanguage");
  function protectReportTerms(value, games) {
    const terms=[], candidates=[];
    for (const game of games || []) {
      if(game.game_name)candidates.push(String(game.game_name));
      if(game.developer)candidates.push("@"+String(game.developer).replace(/^@+/,""));
      if(game.tag)candidates.push("#"+cleanTag(game.tag));
    }
    candidates.push("Steem Games","Steem","$STEEM","Do2Earn","@do2earn","@ukraine-steem","@amarbanglablog","@cotina","Ukraine on Steem","আমার বাংলা ব্লগ","Comunidad Latina","We Stand with Ukraine.");
    let output=String(value);
    for(const term of [...new Set(candidates)].sort((a,b)=>b.length-a.length)){
      if(!term)continue;
      const token="SGKEEP"+terms.length+"TOKEN";
      const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
      output=output.replace(new RegExp(escaped,"gi"),token);
      if(output.includes(token))terms.push({token,term});
    }
    return {output,terms};
  }
  async function translatePlainText(value,target,games){
    if(!value||target==="en")return value;
    const protectedText=protectReportTerms(value,games),source=protectedText.output,chunks=[];
    for(let i=0;i<source.length;){
      let end=Math.min(i+2800,source.length);
      if(end<source.length){const boundary=source.lastIndexOf(" ",end);if(boundary>i+1200)end=boundary;}
      chunks.push(source.slice(i,end));i=end;
    }
    const translated=[];
    for(const chunk of chunks){
      const url="https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl="+encodeURIComponent(target)+"&dt=t&q="+encodeURIComponent(chunk);
      let data=null, lastError=null;
      const endpoints=[
        url,
        "https://api.allorigins.win/raw?url="+encodeURIComponent(url),
        "https://api.codetabs.com/v1/proxy?quest="+encodeURIComponent(url)
      ];
      for(const endpoint of endpoints){
        try{
          const response=await fetch(endpoint,{method:"GET",mode:"cors",cache:"no-store"});
          if(!response.ok)throw new Error("Translation endpoint returned HTTP "+response.status+".");
          data=await response.json();
          if(!Array.isArray(data?.[0]))throw new Error("Translation endpoint returned an unreadable response.");
          break;
        }catch(error){lastError=error;}
      }
      if(!data)throw new Error("Translation service is unreachable from this browser. "+(lastError?.message||"Please retry later."));
      translated.push(data[0].map(part=>part?.[0]||"").join(""));
    }
    let result=translated.join("");
    for(const item of protectedText.terms)result=result.split(item.token).join(item.term);
    return result;
  }
  async function translateReportHtml(markdown,target,games,onProgress){
    // Keep the Steem cover placeholder as the exact first report line.
    // Remove it before HTML parsing/translation, then restore it unchanged.
    const coverPattern = /^!\[image cover\]\(\)\s*/i;
    const hasCoverMarker = coverPattern.test(markdown);
    const coverPrefix = hasCoverMarker ? "![image cover]()\n\n" : "";
    const translatableMarkdown = hasCoverMarker ? markdown.replace(coverPattern,"") : markdown;
    if(target==="en")return coverPrefix + markdownToHtml(translatableMarkdown);
    const parsed=new DOMParser().parseFromString(markdownToHtml(translatableMarkdown),"text/html");
    const walker=parsed.createTreeWalker(parsed.body,NodeFilter.SHOW_TEXT),tasks=[];
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(node.nodeValue.trim()&&!/^(SCRIPT|STYLE)$/i.test(node.parentElement?.tagName||""))tasks.push(async()=>{node.nodeValue=await translatePlainText(node.nodeValue,target,games);});
    }
    for(const element of parsed.body.querySelectorAll("[alt],[title],[aria-label]")){
      for(const attribute of ["alt","title","aria-label"]){
        const value=element.getAttribute(attribute);
        if(value&&value.trim())tasks.push(async()=>element.setAttribute(attribute,await translatePlainText(value,target,games)));
      }
    }
    const total=tasks.length;
    let completed=0;
    const workers=Array.from({length:2},async()=>{
      while(tasks.length){
        const task=tasks.shift();
        await task();
        completed++;
        if(onProgress)onProgress(completed,total);
      }
    });
    await Promise.all(workers);
    const preservedStyles = Array.from(parsed.head.querySelectorAll("style"))
      .map(style => style.outerHTML)
      .join("\n");
    return coverPrefix + (preservedStyles ? preservedStyles + "\n" : "") + parsed.body.innerHTML;
  }

  function setProgress(percent, label, type = "") {
    const safe = Math.max(0, Math.min(100, Math.round(percent)));
    $("reportProgressCard").hidden = false;
    progressWrap.hidden = false;
    progressBar.value = safe;
    progressPercent.textContent = safe + "%";
    progressLabel.textContent = label;
    const targetStatus = window.sgReportsActiveReportMode === "steemPlatforms" ? $("platformReportStatus") : reportStatus;
    if (targetStatus) {
      targetStatus.textContent = label;
      targetStatus.className = "status " + type;
    }
  }

  function setModeControlsDisabled(disabled) {
    document.querySelectorAll('input[name="reportMode"]').forEach(radio => { radio.disabled = disabled; });
  }

  function utf8Bytes(value) {
    return new TextEncoder().encode(String(value || "")).length;
  }

  function compactInlineStyles(html) {
    return html.replace(/\bstyle=(['"])(.*?)\1/gi, (full, quote, css) => {
      const declarations = css.split(";");
      const byProperty = new Map();
      for (const declaration of declarations) {
        const colon = declaration.indexOf(":");
        if (colon < 1) continue;
        const property = declaration.slice(0, colon).trim().toLowerCase();
        let value = declaration.slice(colon + 1).trim()
          .replace(/\s+/g, " ")
          .replace(/\s*([:,])\s*/g, "$1")
          .replace(/\s*\/\s*/g, "/");
        value = value.replace(/#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3\b/gi, "#$1$2$3");
        if (property && value) byProperty.set(property, value);
      }
      return byProperty.size
        ? "style=" + quote + Array.from(byProperty, ([property,value]) => property + ":" + value).join(";") + quote
        : "";
    });
  }

  function optimizeReportHtml(value) {
    let html = String(value || "");
    html = html.replace(/<!--[\s\S]*?-->/g, "");
    html = compactInlineStyles(html);

    // Compact repeated attributes without changing report content or layout.
    // Keep explicit noopener protection for links that open a new tab.
    html = html.replace(/\s+rel=['"]noopener noreferrer['"]/gi, " rel=noopener");
    html = html.replace(/\b(target|width|height|cellpadding|cellspacing|border)=['"]([a-z0-9_-]+)['"]/gi, "$1=$2");
    html = html.replace(/\s+aria-hidden=['"]true['"]/gi, "");
    html = html.replace(/\s+decoding=['"]async['"]/gi, "");

    // Inherit alignment and spacing from the game table instead of repeating
    // the same long inline CSS on every cell.
    html = html.replace(
      /(<table\b[^>]*class=['"]sg-games-table['"][^>]*style=['"])([^'"]*)(['"])/i,
      (match, open, css, close) => open + css + (css.endsWith(";") ? "" : ";") + "text-align:center;white-space:nowrap;vertical-align:middle" + close
    );
    html = html.replace(/<td\s+align=['"]center['"]\s+style=['"][^'"]*['"]>/gi, "<td>");
    html = html.replace(/<th\s+style=['"]padding:5px 6px;text-align:center;['"]>/gi, "<th>");

    // Shorten repeated image and Vote button styles without changing their look.
    html = html.replace(/style=['"]display:block!important;width:144px!important;height:96px!important;max-width:144px!important;min-width:0!important;object-fit:contain!important;margin:auto;['"]/gi,
      "style='display:block;width:144px;height:96px;object-fit:contain;margin:auto'");
    html = html.replace(/style="display:inline-flex;align-items:center;justify-content:center;gap:3px;min-height:27px;padding:4px 8px;margin-top:5px;background:#15803d;border:0;border-radius:7px;color:#fff!important;text-decoration:none;font-family:inherit;font-size:14px;font-weight:800;white-space:nowrap;"/gi,
      "style='display:inline-block;padding:4px 8px;margin-top:5px;background:#15803d;border-radius:7px;color:#fff;text-decoration:none;font-size:14px;font-weight:800;white-space:nowrap'");

    // Cap only the free-form description of Today Game; all game statistics,
    // rankings, chart values, links, and developer information remain intact.
    html = html.replace(/(<p style=['"]margin:13px 0 0;text-align:left;line-height:1\.7;['"]>)([\s\S]*?)(<\/p>)/i,
      (match, open, body, close) => body.length > 1200 ? open + body.slice(0, 1200).replace(/\s+\S*$/, "") + "… " + close : match);

    html = html.replace(/>\s+</g, "><");
    html = html.replace(/[ \t]+\n/g, "\n");
    html = html.replace(/\n[ \t]+/g, "\n");
    html = html.replace(/\n{3,}/g, "\n\n");
    html = html.split("\n").map(line => line.trim()).join("\n");
    html = html.replace(/ {2,}/g, " ");
    html = html.replace(/\s+(?=\/?>)/g, "");
    // Remove redundant CSS separators while leaving all text and sections intact.
    html = html.replace(/;{2,}/g, ";").replace(/: /g, ":").replace(/; /g, ";");
    return html.trim();
  }

  function updateSizeMeter() {
    if (!sizeMeter) return;
    const bytes = utf8Bytes(editor.value);
    const kb = (bytes / 1024).toFixed(2);
    sizeMeter.textContent = kb + " KB / 64 KB maximum · " + bytes.toLocaleString("en-US") + " bytes";
    sizeMeter.className = "small " + (bytes > MAX_BYTES ? "error" : bytes > TARGET_BYTES ? "warn" : "ok");
    sizeMeter.setAttribute("aria-label", "Report body size: " + bytes + " bytes");
    if (bytes > MAX_BYTES) {
      reportStatus.textContent = "Report exceeds the 64 KB publishing limit. Use Optimize Report or shorten the content before publishing.";
      reportStatus.className = "status error";
    } else if (bytes > TARGET_BYTES) {
      reportStatus.textContent = "Report is below the hard limit but above the recommended 58 KB safety target.";
      reportStatus.className = "status warn";
    }
    if (optimizeBtn) optimizeBtn.disabled = !editor.value.trim();
    copyBtn.disabled = !editor.value.trim() || bytes > MAX_BYTES;
  }

  function optimizeCurrentReport() {
    if (!editor.value.trim()) return;
    const before = utf8Bytes(editor.value);
    const optimized = optimizeReportHtml(editor.value);
    editor.value = optimized;
    const after = utf8Bytes(optimized);
    updateSizeMeter();
    setProgress(progressBar.value, "Report optimized: " + before.toLocaleString("en-US") + " → " + after.toLocaleString("en-US") + " bytes (" + Math.max(0, before-after).toLocaleString("en-US") + " bytes saved).", after > MAX_BYTES ? "error" : after > TARGET_BYTES ? "warn" : "ok");
  }

  function gameSlug(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function gamePageUrl(game) {
    const slug = gameSlug(game?.game_name || "") || "game";
    return SITE_BASE + "/games/" + slug + "/";
  }

  function logoUrl(game) {
    const file = String(game.game_logo || "").trim();
    if (!file) return SITE_BASE + "/assets/images/game-placeholder.svg";
    if (/^https?:\/\//i.test(file)) return file;
    if (file.includes("/")) return SITE_BASE + "/" + file.replace(/^\/+/, "");
    return SITE_BASE + "/assets/games-logos/" + file;
  }

  function buildStatusAnalysis(games, totals) {
    const ranked = games.slice().sort((a,b) => Number(b.points || 0) - Number(a.points || 0));
    const top = ranked[0];
    const second = ranked[1];
    const topShare = totals.points > 0 && top ? Math.round(Number(top.points || 0) / totals.points * 100) : 0;
    const active = games.length;
    const postsPerGame = active ? Math.round(totals.posts / active) : 0;
    const voteLeaders = games.slice().sort((a,b) => Number(b.votes || 0) - Number(a.votes || 0));
    const voteLeader = voteLeaders[0];
    const openings = [
      "The current SG table shows a diverse Steem gaming scene, with projects competing through community activity, published content, and votes. The leading position belongs to " + (top?.game_name || "the current top-ranked game") + ", which accounts for about " + topShare + "% of the points recorded across active listings.",
      "My reading of today's SG rankings is that visibility and community participation remain closely connected. " + (top?.game_name || "The leading game") + " currently heads the table, while the rest of the directory gives players several different experiences to explore.",
      "Today's figures offer a useful snapshot of the Steem gaming ecosystem: " + active + " active games are listed, and the points table provides a simple way to discover projects receiving community attention. " + (top?.game_name || "The top-ranked title") + " leads at the moment."
    ];
    const middle = [
      "A ranking is only one part of the story. Every game can build its position by welcoming new players, encouraging regular gameplay, and helping users share genuine experiences. I invite developers and community members to keep their game information current and bring more players into the SG directory.",
      "Points should be treated as a discovery signal, not a final judgement of game quality. A lower-ranked title can still offer excellent gameplay or a strong niche community. Try different games, publish useful gameplay posts, and use the Vote button on SG to show which projects deserve more visibility.",
      "The best way to strengthen this ecosystem is through real participation: play the games, explain what makes them enjoyable, publish screenshots or guides, and support projects with an SG vote. Consistent community activity can help promising games become easier to discover."
    ];
    const secondLine = second
      ? " " + second.game_name + " follows in second place, which shows that the leaderboard is not defined by a single project alone."
      : "";
    return randomItem(openings) + secondLine + " " + randomItem(middle);
  }

  function buildStatParagraphs(games, totals) {
    const ranked = games.slice().sort((a,b) => Number(b.points || 0) - Number(a.points || 0) || String(a.game_name || "").localeCompare(String(b.game_name || "")));
    const postRanked = games.slice().sort((a,b) => Number(b.posts || 0) - Number(a.posts || 0));
    const voteRanked = games.slice().sort((a,b) => Number(b.votes || 0) - Number(a.votes || 0));
    const userRanked = games.slice().sort((a,b) => Number(b.users || 0) - Number(a.users || 0));
    const pointLeader = ranked[0];
    const postLeader = postRanked[0];
    const voteLeader = voteRanked[0];
    const userLeader = userRanked[0];
    const average = key => games.length ? totals[key] / games.length : 0;
    const pointShare = game => totals.points > 0 ? Number(game.points || 0) / totals.points * 100 : 0;
    const postShare = game => totals.posts > 0 ? Number(game.posts || 0) / totals.posts * 100 : 0;
    const userShare = game => totals.users > 0 ? Number(game.users || 0) / totals.users * 100 : 0;
    const voteShare = game => totals.votes > 0 ? Number(game.votes || 0) / totals.votes * 100 : 0;
    const ordinal = n => n === 1 ? "first" : n === 2 ? "second" : n === 3 ? "third" : n + "th";
    const gameDescriptions = ranked.map((game,index) => {
      const name = game.game_name || "Unnamed game";
      const parts = [
        name + " is " + ordinal(index + 1) + " in the points ranking with " + fmt(game.points) + " points",
        fmt(game.posts) + " posts",
        fmt(game.users) + " recorded users",
        fmt(game.votes) + " SG votes"
      ];
      const standout = [];
      if (game === pointLeader) standout.push("the strongest points position");
      if (game === postLeader) standout.push("the highest post count");
      if (game === userLeader) standout.push("the largest recorded user count");
      if (game === voteLeader) standout.push("the highest SG vote count");
      const context = standout.length ? "; notably, it also records " + standout.join(" and ") : "";
      const interpretations = [
        "Together, these figures place it at " + pointShare(game).toFixed(1) + "% of all listed points" + context + ".",
        "Its share of the directory's combined points is " + pointShare(game).toFixed(1) + "%" + context + ".",
        "This represents " + pointShare(game).toFixed(1) + "% of total points in the current snapshot" + context + "."
      ];
      return parts.join(", ") + randomItem(interpretations);
    });
    const openings = [
      "A game-by-game reading of today's SG table shows how differently the listed projects are performing. ",
      "Looking across every entry rather than only the top of the leaderboard reveals the distinct activity profiles of the games. ",
      "The current database snapshot provides a detailed comparison of all " + games.length + " listed games. "
    ];
    const closings = [
      "The point shares below show how much each title contributes to the combined leaderboard score.",
      "Taken together, these individual records explain the current ranking while keeping content, users, and SG votes visible as separate measures.",
      "This comparison uses the same four live database measures for every game, making the differences between projects easier to assess."
    ];
    const paragraphOne = randomItem(openings) + gameDescriptions.join(" ") + " " + randomItem(closings);

    const topThree = ranked.slice(0,3);
    const topThreePoints = topThree.reduce((sum,g) => sum + (Number(g.points) || 0),0);
    const topThreeShare = totals.points > 0 ? topThreePoints / totals.points * 100 : 0;
    const activePoints = games.filter(g => Number(g.points) > 0).length;
    const activePosts = games.filter(g => Number(g.posts) > 0).length;
    const activeUsers = games.filter(g => Number(g.users) > 0).length;
    const activeVotes = games.filter(g => Number(g.votes) > 0).length;
    const postPerGame = average("posts");
    const userPerGame = average("users");
    const votePerGame = average("votes");
    const pointPerGame = average("points");
    const pointSpread = pointLeader ? Number(pointLeader.points || 0) - Number(ranked[ranked.length - 1]?.points || 0) : 0;
    const leaders = [
      pointLeader ? pointLeader.game_name + " leads points (" + fmt(pointLeader.points) + ")" : "",
      postLeader ? postLeader.game_name + " leads posts (" + fmt(postLeader.posts) + ")" : "",
      userLeader ? userLeader.game_name + " leads recorded users (" + fmt(userLeader.users) + ")" : "",
      voteLeader ? voteLeader.game_name + " leads SG votes (" + fmt(voteLeader.votes) + ")" : ""
    ].filter(Boolean);
    const conclusions = [
      "Overall, the table describes an ecosystem with " + activePoints + " of " + games.length + " games currently recording points, " + activePosts + " recording posts, " + activeUsers + " recording users, and " + activeVotes + " recording SG votes. The top three games account for " + topThreeShare.toFixed(1) + "% of all points, while the average listing has " + fmt(pointPerGame) + " points, " + fmt(postPerGame) + " posts, " + fmt(userPerGame) + " recorded users, and " + fmt(votePerGame) + " votes. These figures suggest " + (topThreeShare >= 70 ? "a strongly concentrated points leaderboard, where a small group currently holds most of the scoring weight" : topThreeShare >= 45 ? "a leaderboard with a noticeable leading group, alongside meaningful participation from the rest of the directory" : "a comparatively distributed points leaderboard, with the leading group accounting for less than half of the total") + ".",
      "The leading positions are spread across the following measures: " + leaders.join("; ") + ". This distinction matters because a game can attract posts, users, or votes without holding the top points position. The points gap between first and last place is " + fmt(pointSpread) + ", and " + (activePosts === games.length ? "every listed game has recorded posts" : (games.length - activePosts) + " games currently show no recorded posts") + ". The directory therefore contains both established activity and opportunities for quieter projects to grow their player and creator communities.",
      "The figures should be read as a snapshot of SG's recorded activity, not as a judgement of gameplay quality or proof of long-term momentum. " + (topThreeShare >= 60 ? "The concentration of points among the top three makes it especially valuable for other developers to build consistent participation and improve discoverability." : "The spread of points leaves room for several projects to strengthen their position through sustained community involvement.") + " With averages of " + fmt(postPerGame) + " posts and " + fmt(userPerGame) + " recorded users per game, the clearest opportunity across the directory is to turn discovery into real play, original gameplay content, and regular community participation."
    ];
    const paragraphTwo = randomItem(conclusions) + " " + randomItem([
      "Players can help by exploring titles beyond the leaders, sharing useful gameplay posts, and voting for the games they genuinely enjoy.",
      "Developers can use these comparisons to identify where their communities are active and where clearer onboarding, fresh content, or player engagement could make a difference.",
      "The strongest path forward is practical community support: play, publish original experiences, welcome new users, and use SG votes to recognise games worth discovering."
    ]);
    return [paragraphOne, paragraphTwo];
  }

  function buildPostsChart(games, compact = false) {
    const rows = [];
    const cur8 = games.find(g => cleanTag(g.tag) === "cur8");
    for (const g of games) {
      const tag = cleanTag(g.tag);
      if (!tag || tag === "drugwars-fight") continue;
      if (tag === "cur8") {
        if (cur8 && !rows.some(x => x.tag === "cur8")) rows.push({tag, name:"CUR8 Games", posts:Number(cur8.posts)||0});
        continue;
      }
      rows.push({tag, name:String(g.game_name||tag), posts:Number(g.posts)||0});
    }
    const max = Math.max(1, ...rows.map(x => x.posts));
    const colors = ["#2563eb","#0d9488","#7c3aed","#ea580c","#0891b2","#db2777","#65a30d"];
    const bars = rows.map((x,i) => {
      const w = Math.max(x.posts ? 1 : 0, Math.round(x.posts/max*100));
      return "<div style='display:grid;grid-template-columns:minmax(90px,145px) minmax(0,1fr);gap:8px;align-items:center;margin:9px 0;'><strong style='font-size:12px;text-align:left;overflow-wrap:anywhere;'>"+esc(x.name)+"</strong><div style='height:30px;position:relative;background:#e8edf4;border-radius:7px;overflow:hidden;'><div style='position:absolute;inset:0 auto 0 0;width:"+w+"%;background:"+colors[i%colors.length]+";border-radius:7px;'></div><span style='position:absolute;inset:0;display:flex;align-items:center;justify-content:flex-end;padding:0 10px;color:"+(w>=35?"#ffffff":"#172033")+";font-size:12px;font-weight:800;white-space:nowrap;text-shadow:"+(w>=35?"0 1px 2px rgba(0,0,0,.25)":"none")+";'>"+fmt(x.posts)+"</span></div></div>";
    }).join("");
    const total = rows.reduce((n,x)=>n+x.posts,0);
    const leader = rows.slice().sort((a,b)=>b.posts-a.posts)[0];
    const lowest = rows.filter(x=>x.posts>0).slice().sort((a,b)=>a.posts-b.posts)[0];
    const active = rows.filter(x=>x.posts>0).length;
    const leaderShare = total && leader ? (leader.posts/total*100).toFixed(1) : "0";
    const note = rows.length
      ? compact
        ? "<p style='margin:12px 0 0;line-height:1.55;'>"+rows.length+" game tags: <strong>"+fmt(total)+" total posts</strong>. "+(leader?leader.name:"The leading game")+" leads with "+fmt(leader.posts)+" posts ("+leaderShare+"%). "+active+"/"+rows.length+" games have posts. Counts reflect the SG database snapshot; CUR8 shows the selected CUR8 game's posts.</p>"
        : "<p style='margin:16px 0 9px;line-height:1.65;'>The chart compares "+rows.length+" dedicated game tags and shows a combined total of <strong>"+fmt(total)+" posts</strong> in the SG database. <strong>"+(leader?leader.name:"The leading game")+"</strong> ranks first with "+fmt(leader.posts)+" posts, representing "+leaderShare+"% of all posts included in this chart.</p><p style='margin:0 0 9px;line-height:1.65;'>"+active+" out of "+rows.length+" games have at least one recorded post. "+(lowest?"At the other end, "+lowest.name+" has the lowest non-zero count, with "+fmt(lowest.posts)+" posts. ":"")+"The gap between the most active game and the remaining communities shows that posting activity is concentrated unevenly across the game tags.</p><p style='margin:0;line-height:1.65;'>These figures are based on the post totals currently stored for each dedicated tag in the Steem Games database. They provide a snapshot of community publishing activity, not a measure of votes, players, or gameplay sessions. The CUR8 Games row represents only the selected CUR8 game's post count, as specified for this report.</p>"
      : "<p>No dedicated game-tag statistics are currently available in the SG database.</p>";
    return "<div style='border:2px solid #475569;border-radius:14px;background:#f1f5f9;padding:16px;margin:18px 0;color:#172033;'><h2 style='margin:0 0 14px;font-size:20px;'>📊 Chart of Games Posts Statistics</h2>"+(bars||"<p>No game tags available.</p>")+note+"</div>";
  }
  function buildTodayGame(games, compact = false) {
    const g = randomItem(games); if (!g) return "";
    const tag = cleanTag(g.tag), rawAbout = String(g.about||"").trim();
    const aboutLimit = compact ? 600 : 1200;
    const about = rawAbout.length > aboutLimit ? rawAbout.slice(0, aboutLimit).trimEnd().replace(/\s+\S*$/, "") + "…" : rawAbout;
    const playUrl = gamePageUrl(g);
    const playButton = "<div style='text-align:center;margin-top:15px;'><a href='"+esc(playUrl)+"' target='_blank' rel='noopener noreferrer' style='display:inline-flex;align-items:center;justify-content:center;padding:11px 22px;background:#15803d;border:1px solid #166534;border-radius:10px;color:#fff!important;text-decoration:none;font-size:16px;font-weight:800;box-shadow:0 3px 0 #166534;'>🎮 Play Now!</a></div>";
    return "<div style='border:2px solid #475569;border-radius:14px;background:#fef3c7;padding:16px;margin:18px 0;color:#172033;'><h2 style='margin:0 0 14px;font-size:20px;'>🎮 Today Game</h2><div style='text-align:center;margin:8px 0 14px;'><img src='"+esc(logoUrl(g))+"' alt='"+esc(g.game_name)+"' style='width:300px;height:220px;max-width:100%;object-fit:contain;'></div><div style='text-align:left;line-height:1.9;'><strong>⭐ Points:</strong> "+fmt(g.points)+"<br><strong>📄 Posts Numbers:</strong> "+fmt(g.posts)+"<br><strong>#️⃣ Dedicated Tag:</strong> "+(tag?"#"+esc(tag):"Not listed")+"<br><strong>👩‍💻 Developer:</strong> "+(String(g.developer||"").trim() ? "@"+esc(String(g.developer).trim().replace(/^@+/, "")) : "Not listed")+"<br><strong>🗂️ Genres:</strong> "+esc(g.genres||"Not listed")+"</div><p style='margin:13px 0 0;text-align:left;line-height:1.7;'>"+(about?esc(about):"No game description is currently available.")+"</p>"+playButton+"</div>";
  }

  function buildReport(games, date, language) {
    const ranked = games.slice().sort((a,b) => Number(b.points || 0) - Number(a.points || 0) || String(a.game_name).localeCompare(String(b.game_name)));
    const totals = games.reduce((acc,g) => {
      acc.points += Number(g.points) || 0;
      acc.posts += Number(g.posts) || 0;
      acc.votes += Number(g.votes) || 0;
      acc.users += Number(g.users) || 0;
      return acc;
    }, {points:0,posts:0,votes:0,users:0});

    const tableRows = ranked.map((game,index) => {
      const name = esc(game.game_name || "Unnamed game");
      const logo = esc(logoUrl(game));
      const info = esc(gamePageUrl(game));
      const tag = cleanTag(game.tag);
      const developer = accountName(game.developer);
      const tagUrl = tag ? "https://www.steemx.org/created/" + encodeURIComponent(tag) : "";
      const developerUrl = developer ? "https://www.steemx.org/@" + encodeURIComponent(developer) : "";
      const tagCell = tag ? "<a href='" + tagUrl + "' target='_blank' rel='noopener noreferrer'>#" + esc(tag) + "</a>" : "—";
      const developerCell = developer ? "<a href='" + developerUrl + "' target='_blank' rel='noopener noreferrer'>@" + developer + "</a>" : esc(game.developer || "Not listed");
      const logoCell = "<a href='" + info + "' target='_blank' rel='noopener noreferrer'><img src='" + logo + "' width='144' height='96' alt='" + name + "' style='display:block!important;width:144px!important;height:96px!important;max-width:144px!important;min-width:0!important;object-fit:contain!important;margin:auto;'></a>";
      const voteCell = '<a href="' + SITE_BASE + '/#steemgamesComponent" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;justify-content:center;gap:3px;min-height:27px;padding:4px 8px;margin-top:5px;background:#15803d;border:0;border-radius:7px;color:#fff!important;text-decoration:none;font-family:inherit;font-size:14px;font-weight:800;white-space:nowrap;">✅Vote</a>';
      const pointsCell = "<div style='text-align:center;white-space:nowrap;'><strong style='font-size:18px;line-height:1.2;'>" + fmt(game.points) + "</strong><br>" + voteCell + "</div>";
      return "<tr><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;white-space:nowrap;'>" + (index+1) + "</td><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;'>" + logoCell + "</td><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;'>" + pointsCell + "</td><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;white-space:nowrap;'>" + fmt(game.posts) + "</td><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;white-space:nowrap;font-weight:700;'><strong>" + tagCell + "</strong></td><td align='center' style='padding:4px 6px;text-align:center;vertical-align:middle;white-space:nowrap;font-weight:700;'><strong>" + developerCell + "</strong></td></tr>";
    }).join("\n");
    const gameTable = "<div class='sg-games-table-wrap' style='width:100%;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;margin:12px 0 18px;'><table class='sg-games-table' cellpadding='4' cellspacing='0' border='1' style='width:auto;max-width:100%;min-width:0;margin:0 auto;border-collapse:collapse;table-layout:auto;font-size:13px;white-space:nowrap;'><thead><tr><th style='padding:5px 6px;text-align:center;'>Rank</th><th style='padding:5px 6px;text-align:center;'>Game</th><th style='padding:5px 6px;text-align:center;'>Points</th><th style='padding:5px 6px;text-align:center;'>Posts</th><th style='padding:5px 6px;text-align:center;'>Dedicated Tag</th><th style='padding:5px 6px;text-align:center;'>Developer</th></tr></thead><tbody>" + tableRows + "</tbody></table></div>";

    const eligibleDevelopers = Array.from(new Set(ranked.map(game => accountName(game.developer)).filter(Boolean)));
    const selectedDeveloper = eligibleDevelopers.length ? randomItem(eligibleDevelopers) : "";
    const beneficiaryText = selectedDeveloper
      ? "10% of the author rewards from this daily report is allocated to a random selected developer."
      : "No valid developer account is currently available in the SG database, so a 10% developer beneficiary cannot be assigned. Please review the Developer fields before publishing.";
    const topTags = [];
    for (const game of ranked) {
      const tag = cleanTag(game.tag);
      if (tag && !topTags.includes(tag)) topTags.push(tag);
      if (topTags.length === 8) break;
    }
    const tags = Array.from(new Set(["steemgame", ...topTags, "sg-dailyreport"]));
    const title = "🎮 Steem Games | 📄 Daily Report | 📆 " + date;
    const sgLink = "<a href='" + SITE_BASE + "' target='_blank' rel='noopener noreferrer'>Steem Games</a>";
    const compactReport = language !== "en";
    const introFirst = compactReport
      ? sgLink + " lists games on the Steem blockchain. Explore games, vote daily to support their rankings, and publish gameplay content to earn $STEEM."
      : sgLink + " is a directory and information hub for games on the Steem blockchain. On " + sgLink + ", you can access information about all these games. Discover new games on the Steem blockchain and vote for your favourites every day to help improve their points on " + sgLink + ". Play the games you enjoy and earn more $STEEM by creating and publishing gameplay content about them on Steem platforms.";
    const introSecond = compactReport ? "Developers can invite their communities to vote for their games." : "Game developers can invite their communities to vote for their games on " + sgLink + " to help improve their rankings.";
    const postsChart = buildPostsChart(games, compactReport);
    const todayGame = buildTodayGame(games, compactReport);
    const communitySupportCard = "<div style='border:2px solid #2563eb;border-radius:12px;background:#eaf4ff;padding:16px 18px;margin:10px 0 18px;color:#172033;'><h2 style='margin:0 0 12px;text-align:left;color:#1d4ed8;font-size:20px;font-weight:700;line-height:1.3;'>👥 Community Support</h2><p style='margin:0 0 12px;text-align:left;line-height:1.7;'>10% of the author rewards from this daily report is allocated to the curators of &quot;Steem Alliance&quot; community;</p><p style='margin:0 0 12px;text-align:left;line-height:1.8;'>👤 @nusuranur: <strong>5% Beneficiaries</strong><br>👤 @alsarzilsiam: <strong>5% Beneficiaries</strong></p><p style='margin:0 0 12px;text-align:left;line-height:1.7;'>We invite all Steem curation teams to review the daily reports from the Steem Games website and, if they wish, to support them by including these reports in their curation lists;</p><p style='margin:0 0 12px;text-align:left;line-height:1.7;'>🗒️<strong><a href='/created/sg-dailyreport' target='_blank' rel='noopener noreferrer' style='color:#1d4ed8;text-decoration:underline;'>Daily Reports of Steem Games Website</a></strong></p><p style='margin:0;text-align:left;line-height:1.7;'>CC: @ahsansharif @dasudi @m-fdo @adeljose @max-pro @oswaldocuarta @lhorgic @uzma4882 @mvchacin @ruthjoe</p></div>";
    const html = [
      "![Image cover]()",
      "",
      "### Hello to All Fans and Developers of Steem Blockchain Games.",
      "",
      "<div style='border:2px solid #343a40;border-radius:16px;background:#fff;padding:18px 16px;margin:14px 0;color:#172033;text-align:center;'><img src='"+SITE_BASE+"/assets/images/steemgames_logo.webp' alt='Official Steem Games Logo' width='92' height='92' style='display:block;width:92px;height:92px;max-width:100%;object-fit:contain;margin:0 auto 10px;'><h2 style='margin:0 0 12px;font-size:20px;'>What's Steem Games website?</h2><div style='text-align:left;'><p style='margin:0 0 12px;line-height:1.7;'>"+introFirst+"</p><p style='margin:0;line-height:1.7;'>"+introSecond+"</p></div><a href='"+SITE_BASE+"' target='_blank' rel='noopener noreferrer' style='display:block;width:100%;max-width:100%;margin:14px auto 22px;text-decoration:none;'><img src='https://raw.githubusercontent.com/do2earn/steemgames/420429561c7fff7736d6cd297ba20e8ea82b9f9e/bots/sg-reports-generator/images/explore-sg-btn.png' alt='Explore Steem Games' style='display:block;width:100%;max-width:100%;height:auto;margin:0 auto;border:0;'></a></div>",
      '<div style="height:16px;line-height:16px;"></div>',
      "",
      "<hr>",
      "",
      "<div style='border:2px solid #475569;border-radius:14px;background:#e0f2fe;padding:16px;margin:16px 0;color:#172033;'>",
      "<h2 style='margin:0 0 10px;font-size:20px;'>SG Developer Updates</h2>",
      "",
      "</div>",
      "",
      "# Steem Games Statistics",
      "",
      gameTable,
      "",
      postsChart,
      "",
      todayGame,
      "",
      language==="en" ? communitySupportCard :
      language==="uk" ? "<div style='border:3px solid #0057b8;border-radius:12px;background:#fff4b8;padding:16px 18px;margin:10px 0 18px;color:#172033;text-align:center;'><h2 style='margin:0 0 12px;font-size:22px;'>🇺🇦 We Stand with Ukraine.</h2><img src='https://raw.githubusercontent.com/do2earn/steemgames/20f7ae6291974091c0fcebe6c9d8b4ef72ef3d52/assets/images/we-stand-with-ukraine.png' alt='We Stand with Ukraine' style='display:block;width:100%;max-width:520px;height:auto;margin:0 auto 12px;'><p style='margin:0;font-weight:700;line-height:1.7;'>10% of the author rewards from this daily report is allocated to curator profile of “Ukraine on Steem” community (@ukraine-steem).</p></div>" :
      language==="bn" ? "<div style='border:3px solid #dc2626;border-radius:12px;background:#e5f4d7;padding:16px 18px;margin:10px 0 18px;color:#172033;'><h2 style='margin:0 0 12px;font-size:20px;'>🤝 Community Support</h2><p style='margin:0;font-weight:700;line-height:1.7;'>10% of the author rewards from this daily report is allocated to curator profile of “আমার বাংলা ব্লগ” community (@amarbanglablog).</p></div>" :
      language==="es" ? "<div style='border:3px solid #2563eb;border-radius:12px;background:#dbeafe;padding:16px 18px;margin:10px 0 18px;color:#172033;'><h2 style='margin:0 0 12px;font-size:20px;'>🤝 Community Support</h2><p style='margin:0;font-weight:700;line-height:1.7;'>10% of the author rewards from this daily report is allocated to curator profile of “Comunidad Latina” community (@cotina).</p></div>" :
      "<div style='border:2px solid #3f8f45;border-radius:12px;background:#e4f2d5;padding:16px 18px;margin:10px 0 18px;color:#254329;'><h2 style='margin:0 0 18px;text-align:left;color:#286b35;font-size:20px;font-weight:700;line-height:1.3;'>🎁 Selected Developer Rewards</h2><p style='margin:0 0 14px;text-align:left;'>" + esc(beneficiaryText) + "</p>" + (selectedDeveloper ? "<p style='margin:0;text-align:left;font-size:17px;line-height:1.7;'>🎉 <strong>Today Lucky Developer:</strong><br><strong style='font-size:21px;'>@" + esc(selectedDeveloper) + "</strong></p>" : "") + "</div>",
      "",
      "<p style='margin:18px 0 8px;text-align:center;font-size:12px;line-height:1.7;'><a href='" + SITE_BASE + "' target='_blank' rel='noopener noreferrer'>Explore Steem Games</a> &nbsp;·&nbsp; <a href='" + SITE_BASE + "/faq.html' target='_blank' rel='noopener noreferrer'>Frequency Questions (FAQ)</a> &nbsp;·&nbsp; <a href='" + SITE_BASE + "/about.html' target='_blank' rel='noopener noreferrer'>About Steem Games</a></p>",
      "",
      "<hr style='display:block;border:0;border-top:1px solid #cbd5e1;height:0;margin:14px 0 10px;'>",
      "",
      "<p style='margin:8px 0 0;text-align:center;color:#667085;font-size:11px;line-height:1.6;'>Published by <a href='https://do2earn.dev' target='_blank' rel='noopener noreferrer'>Do2Earn</a> (@do2earn)<br>© <a href='" + SITE_BASE + "' target='_blank' rel='noopener noreferrer'>Steem Games</a> Daily Report</p>"
    ].join("\n");

    return {title,html,tags:tags.map(tag=>"#"+tag).join(" "),summary:{games:games.length,posts:totals.posts,votes:totals.votes,points:totals.points,beneficiaries:language==="en" ? 2 : (selectedDeveloper ? 1 : 0)}};
  }

  async function fetchGames() {
    const response = await fetch(API_BASE + "/api/games", {cache:"no-store"});
    if (!response.ok) throw new Error("SG database API returned HTTP " + response.status + ".");
    const data = await response.json();
    if (!Array.isArray(data?.games)) throw new Error("The SG database returned an invalid game list.");
    const games = data.games.filter(game => Number(game.is_active) !== 0);
    if (!games.length) throw new Error("No active games were found in the SG database.");
    return {games,lastUpdated:data.last_points_updated_at || null};
  }

  function markdownInline(value) {
    const safeTags = [];
    const preserved = String(value).replace(/<a\b[^>]*>[\s\S]*?<\/a>|<img\b[^>]*>/gi, match => {
      const token = "__SAFE_HTML_" + safeTags.length + "__";
      safeTags.push(match);
      return token;
    });
    return preserved
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, "<img src=\"$2\" alt=\"$1\">")
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "<a href=\"$2\" target=\"_blank\" rel=\"noopener noreferrer\">$1</a>")
      .replace(/__SAFE_HTML_(\d+)__/g, (_, index) => safeTags[Number(index)]);
  }

  function markdownToHtml(markdown) {
    const lines = String(markdown || "").replace(/\r/g, "").split("\n");
    const out = [];
    let paragraph = [];
    let table = [];
    const flushParagraph = () => {
      if (paragraph.length) { out.push("<p>" + markdownInline(paragraph.join(" ")) + "</p>"); paragraph = []; }
    };
    const flushTable = () => {
      if (!table.length) return;
      const parsed = table.map(line => line.trim().replace(/^\||\|$/g, "").split("|").map(cell => cell.trim()));
      const headers = parsed[0] || [];
      const body = parsed.slice(2);
      out.push("<div class='table-wrap'><table><thead><tr>" + headers.map(c => "<th>" + markdownInline(c) + "</th>").join("") + "</tr></thead><tbody>" +
        body.map(row => "<tr>" + headers.map((_,i) => "<td>" + markdownInline(row[i] || "") + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>");
      table = [];
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Preserve complete raw HTML blocks. The game table is wrapped in a
      // <div>, so treating only standalone <table> tags as raw HTML breaks it.
      const blockStart = line.match(/^\s*<(div|table|center|style)\b/i);
      if (blockStart) {
        flushParagraph(); flushTable();
        const tagName = blockStart[1].toLowerCase();
        const raw = [line];
        const countTags = value => {
          const opening = (value.match(new RegExp("<" + tagName + "\\b(?![^>]*\\/\\s*>)[^>]*>", "gi")) || []).length;
          const closing = (value.match(new RegExp("</" + tagName + "\\s*>", "gi")) || []).length;
          return opening - closing;
        };
        let depth = countTags(line);
        while (depth > 0 && i + 1 < lines.length) {
          const nextLine = lines[++i];
          raw.push(nextLine);
          depth += countTags(nextLine);
        }
        out.push(raw.join("\n"));
        continue;
      }
      if (/^\s*<p\b/i.test(line)) { flushParagraph(); flushTable(); out.push(line); continue; }
      // Keep standalone horizontal rules as real HTML instead of escaping them.
      if (/^\s*<hr\b[^>]*>\s*$/i.test(line)) {
        flushParagraph(); flushTable();
        out.push(line.trim());
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(line)) { flushParagraph(); table.push(line); continue; }
      flushTable();
      if (!line.trim()) { flushParagraph(); continue; }
      const heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) { flushParagraph(); const level = heading[1].length; out.push("<h" + level + ">" + markdownInline(heading[2]) + "</h" + level + ">"); continue; }
      if (/^---+$/.test(line.trim())) { flushParagraph(); out.push("<hr>"); continue; }
      if (/^\s*[-*]\s+/.test(line)) { flushParagraph(); out.push("<li>" + markdownInline(line.replace(/^\s*[-*]\s+/, "")) + "</li>"); continue; }
      paragraph.push(line.trim());
    }
    flushParagraph(); flushTable();
    return out.join("\n");
  }

  function showPreview() {
    const content = editor.value.trim();
    if (!content) return;
    const previewTab = window.open("", "_blank");
    if (!previewTab) {
      setProgress(progressBar.value,"The preview tab was blocked. Allow pop-ups for this site, then try again.","warn");
      return;
    }
    const rendered = /<(?:div|p|h[1-6]|table|hr)\b/i.test(content) ? content : markdownToHtml(content);
    previewTab.document.open();
    const previewModeName = window.sgReportsActiveReportMode === "steemPlatforms" ? "Steem Platforms" : "Steem Games";
    previewTab.document.write("<!doctype html><html lang='"+(reportLanguage?.value||"en")+"'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+previewModeName+" Report Preview</title><style>*{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:Arial,Helvetica,sans-serif;color:#263445;line-height:1.65}body{padding:0 20px 30px}.toolbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;margin:0 -20px 22px;background:#14243b;color:#fff;box-shadow:0 2px 10px #0002}.toolbar strong{min-width:0;overflow-wrap:anywhere}.toolbar button{flex:0 0 auto;min-height:40px;border:0;border-radius:8px;padding:9px 15px;background:#fff;color:#14243b;font-weight:700;cursor:pointer}.report{width:100%;max-width:1100px;min-width:0;margin:0 auto;overflow-wrap:anywhere}.report h1,.report h2{color:#17365d;line-height:1.3}.report p{margin:0 0 18px;text-align:justify;overflow-wrap:anywhere}.report a{color:#175bb5;overflow-wrap:anywhere}.table-wrap{width:100%;overflow-x:auto;margin:14px 0 22px}table{border-collapse:collapse;width:100%;table-layout:auto;font-size:12px;font-weight:700}th,td{border:1px solid #cbd5e1;padding:7px 6px;text-align:center;vertical-align:middle;font-weight:700;overflow-wrap:anywhere}th{background:#eaf0f7}.platform-report-wrap{width:100%;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.platform-report-table{width:100%;border-collapse:collapse;table-layout:auto;font:13px/1.5 Arial,sans-serif;color:#263445}.platform-report-table td{vertical-align:middle;overflow-wrap:anywhere}.platform-report-table td[data-label='Platform'] strong{font-size:16px;font-weight:800;line-height:1.35}.platform-report-table img{max-width:84px;height:auto}.sg-games-table-wrap{width:100%;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}.sg-games-table{width:auto;max-width:100%;min-width:0;margin:0 auto;table-layout:auto;white-space:nowrap}.sg-games-table th,.sg-games-table td{white-space:nowrap;overflow-wrap:normal;word-break:normal;padding:4px 5px}.sg-games-table td img{display:block!important;width:144px!important;height:96px!important;max-width:144px!important;min-width:0!important;object-fit:contain!important;vertical-align:middle;margin-left:auto!important;margin-right:auto!important}.sg-games-table td a{white-space:nowrap}.sg-games-table td strong{font-size:20px}li{margin:4px 0}hr{border:0;border-top:1px solid #dce5ef;margin:18px 0}.report .sg-games-table-wrap{margin:14px 0 22px}.report p[style*='font-size:11px']{font-size:11px!important}@media(max-width:680px){body{padding:0 12px 22px}.toolbar{margin:0 -12px 16px;padding:10px 12px;align-items:flex-start;flex-wrap:wrap}.toolbar strong{flex:1 1 160px;font-size:14px}.toolbar button{padding:8px 11px;font-size:13px}.report h2{font-size:20px}.report p{font-size:14px;line-height:1.55;text-align:left}.platform-report-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}.platform-report-table{width:max-content;min-width:1050px;table-layout:auto}.platform-report-table th{white-space:normal}.platform-report-table td{white-space:normal;overflow-wrap:anywhere}.sg-games-table-wrap{overflow-x:auto}.report img{max-width:100%;height:auto}}</style></head><body><header class='toolbar'><strong>"+previewModeName+" · Report Preview</strong><button id='closePreview' type='button'>✕ Close Preview</button></header><main class='report'>" + rendered + "</main></body></html>");
    previewTab.document.close();
    previewTab.document.getElementById("closePreview").addEventListener("click",() => previewTab.close());
    previewTab.focus();
    previewBtn.textContent = "Open Preview Again";
    setProgress(progressBar.value,"HTML report preview opened in a new tab.","ok");
  }

  async function copyTextBox(box,label) {
    if (!box.value.trim()) return;
    try { await navigator.clipboard.writeText(box.value); setProgress(progressBar.value,label+" copied to clipboard.","ok"); }
    catch (_) { box.focus(); box.select(); const ok=document.execCommand("copy"); setProgress(progressBar.value,ok?label+" copied to clipboard.":"Please copy the selected text manually.",ok?"ok":"warn"); }
  }

  createBtn.addEventListener("click", async () => {
    if (window.sgReportsActiveReportMode !== "steemGames") return;
    if (window.sgReportsIsAuthorized !== true) {
      reportStatus.textContent = "Access denied. Log in as @do2earn to create reports.";
      reportStatus.className = "status error";
      return;
    }
    createBtn.disabled = true;
    setModeControlsDisabled(true);
    $("reportProgressCard").hidden = false;
    $("reportEditorSection").hidden = true;
    editor.value = "";
    setProgress(5,"Connecting to the Steem Games database…");
    try {
      const {games,lastUpdated} = await fetchGames();
      setProgress(55,"Preparing the daily ranking and developer beneficiaries…");
      await new Promise(resolve => setTimeout(resolve,20));
      const language = reportLanguage?.value || "en";
      const report = buildReport(games,todayUTC(),language);
      setProgress(62,"Translating the complete report into "+(LANGUAGE_NAMES[language]||language)+"…");
      const translatedHtml = await translateReportHtml(report.html,language,games,(done,total)=>setProgress(62+Math.round(done/Math.max(1,total)*28),"Translating report text ("+done+"/"+total+")…"));
      const translatedTitle = await translatePlainText(report.title,language,games);
      titleBox.value = translatedTitle;
      editor.value = optimizeReportHtml(translatedHtml);
      tagsBox.value = report.tags;
      $("reportEditorSection").hidden = false;
      copyBtn.disabled = utf8Bytes(editor.value) > MAX_BYTES;
      previewBtn.disabled = false;
      updateSizeMeter();
      $("reportResultSummary").textContent = report.summary.games + " active games · " + fmt(report.summary.posts) + " posts · " + fmt(report.summary.votes) + " votes · " + report.summary.beneficiaries + " developer beneficiaries · database points last updated: " + (lastUpdated || "not recorded") + ".";
      setProgress(100,"Daily report generated from the live SG database. Review and edit the HTML, then open the full-page preview and copy.","ok");
    } catch(error) {
      setProgress(progressBar.value,error.message || "Daily report generation failed.","error");
    } finally {
      createBtn.disabled = false;
      setModeControlsDisabled(false);
    }
  });


  if (platformCreateBtn) platformCreateBtn.addEventListener("click", async () => {
    if (window.sgReportsActiveReportMode !== "steemPlatforms") return;
    if (window.sgReportsIsAuthorized !== true) {
      $("platformReportStatus").textContent = "Access denied. Log in as @do2earn to create reports.";
      $("platformReportStatus").className = "status error";
      return;
    }

    platformCreateBtn.disabled = true;
    setModeControlsDisabled(true);
    $("reportProgressCard").hidden = false;
    $("reportEditorSection").hidden = true;
    editor.value = "";
    titleBox.value = "";
    tagsBox.value = "";
    $("reportResultSummary").textContent = "";
    setProgress(3, "Preparing the signed Steem Platforms report request…");

    const parseList = value => {
      if (Array.isArray(value)) return value.map(item => String(item ?? "").trim()).filter(Boolean);
      if (typeof value !== "string" || !value.trim()) return [];
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) return parsed.map(item => String(item ?? "").trim()).filter(Boolean);
      } catch (_) {}
      return value.split(/[\n,;]+/).map(item => item.trim()).filter(Boolean);
    };
    const platformLogoUrl = value => {
      const logo = String(value || "").trim();
      if (!logo) return "";
      if (/^https:\/\/\//i.test(logo)) return logo;
      const file = logo.replace(/^.*[\\/]/, "");
      if (!/^[a-z0-9._-]+$/i.test(file)) return "";
      return new URL("assets/platforms-logos/" + encodeURIComponent(file), window.location.href).href;
    };
    const renderItems = value => {
      const items = parseList(value);
      return items.length ? items.map(item => "<span>" + esc(item) + "</span>").join("<br>") : "<span>—</span>";
    };
    const renderFeatures = value => {
      const items = parseList(value);
      if (!items.length) return "<span>—</span>";
      return "<div class='platform-feature-list'>" + items.map(item =>
        "<div class='platform-feature-item'><span class='platform-feature-bullet' aria-hidden='true'></span><span>" + esc(item) + "</span></div>"
      ).join("") + "</div>";
    };
    const dateTime = value => new Date(value).toLocaleString("en-GB", {
      year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";

    try {
      if (typeof window.sgReportsSignPlatformRequest !== "function") throw Error("REPORT_SIGNING_UNAVAILABLE");
      const signed = await window.sgReportsSignPlatformRequest({ action: "generate", period_hours: 24 });

      setProgress(4, "Admin signature prepared. Sending the signed request to the Steem Games Worker…");
      const response = await fetch(API_BASE + "/api/admin/platform-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ username: "do2earn", payload: signed.payload, message: signed.message, signature: signed.signature })
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw Error(failure?.error || "PLATFORM_REPORT_REQUEST_FAILED");
      }
      if (!response.body?.getReader) throw Error("PLATFORM_REPORT_STREAM_UNAVAILABLE");

      let buffer = "";
      let data = null;
      const decoder = new TextDecoder();
      const reader = response.body.getReader();
      const handleEvent = line => {
        if (!line.trim()) return;
        let event;
        try { event = JSON.parse(line); } catch (_) { throw Error("PLATFORM_REPORT_STREAM_INVALID"); }
        if (event.type === "progress") {
          setProgress(Number(event.percent) || 0, String(event.stage || "Processing Steem Platforms report…"));
        } else if (event.type === "error") {
          throw Error(event.error || "PLATFORM_REPORT_REQUEST_FAILED");
        } else if (event.type === "result") {
          data = event;
        }
      };
      while (true) {
        const chunk = await reader.read();
        buffer += decoder.decode(chunk.value || new Uint8Array(), { stream: !chunk.done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) handleEvent(line);
        if (chunk.done) break;
      }
      if (buffer.trim()) handleEvent(buffer);
      if (data?.success !== true || !data?.report || !Array.isArray(data.report.platforms)) {
        throw Error("PLATFORM_REPORT_RESPONSE_INCOMPLETE");
      }

      const report = data.report;
      const platforms = report.platforms.slice().sort((a, b) =>
        Number(b.posts || 0) - Number(a.posts || 0) ||
        String(a.name || "").localeCompare(String(b.name || ""), "en", { sensitivity: "base" })
      );
      if (!platforms.length) throw Error("NO_ACTIVE_PLATFORMS");
      const language = reportLanguage?.value || "en";
      const start = new Date(report.period_start);
      const end = new Date(report.period_end);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw Error("INVALID_REPORT_PERIOD");
      const dateLabel = end.toISOString().slice(0, 10);

      setProgress(90, "Building the responsive HTML table from the saved database records…");
      const rows = platforms.map((platform, index) => {
        const name = esc(platform.name || "Unnamed platform");
        const url = typeof platform.url === "string" && /^https:\/\//i.test(platform.url) ? platform.url : "";
        const logo = platformLogoUrl(platform.logo);
        const platformContent = "<span style='display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;'>" +
          (logo ? "<img src='" + esc(logo) + "' alt='" + name + " logo' loading='lazy' style='display:block;width:84px;height:84px;object-fit:contain;margin:0 auto;'>" : "") +
          "<strong>" + name + "</strong></span>";
        const linkedPlatform = url
          ? "<a href='" + esc(url) + "' target='_blank' rel='noopener noreferrer' style='display:inline-flex;flex-direction:column;align-items:center;justify-content:center;color:#175bb5;text-decoration:none;'>" + platformContent + "</a>"
          : platformContent;
        const columnWidths = {"Rank":55,"Platform":160,"Last 24 H. Posts":95,"Last 24 H. Authors":105,"Type":120,"Features":210,"Developer(s)":205,"Curator(s)":205};
        const cell = (label, content, extra = "") => "<td data-label='" + label + "' style='box-sizing:border-box;width:" + columnWidths[label] + "px;min-width:" + columnWidths[label] + "px;padding:8px;border:1px solid #cbd5e1;vertical-align:middle;white-space:normal;overflow-wrap:break-word;word-break:normal;" + extra + "'>" + content + "</td>";
        return "<tr>" +
          cell("Rank", String(index + 1), "text-align:center;") +
          cell("Platform", linkedPlatform, "text-align:center;min-width:150px;") +
          cell("Last 24 H. Posts", fmt(platform.posts), "text-align:center;") +
          cell("Last 24 H. Authors", fmt(platform.authors), "text-align:center;") +
          cell("Type", esc(platform.type || "—"), "text-align:center;") +
          cell("Features", renderFeatures(platform.features), "text-align:left;") +
          cell("Developer(s)", renderItems(platform.developers), "text-align:left;") +
          cell("Curator(s)", renderItems(platform.curators), "text-align:left;") +
          "</tr>";
      }).join("");

      const reportHtml = [
        "<style>",
        ".platform-report-wrap{width:100%;overflow-x:auto;margin:16px 0;-webkit-overflow-scrolling:touch}",
        ".platform-report-table{width:100%;border-collapse:collapse;font:13px/1.5 Arial,sans-serif;color:#263445}",
        ".platform-report-table th{padding:9px 7px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;vertical-align:middle}",
        ".platform-report-table td{vertical-align:middle;overflow-wrap:anywhere}",
        ".platform-report-table tbody tr:nth-child(even) td{background:#eff8ff}",
        ".platform-report-table tbody tr:hover td{background:#e0f2fe}",
        ".platform-feature-list{display:flex;flex-direction:column;gap:0;min-width:0}",
        ".platform-feature-item{display:flex;align-items:flex-start;gap:5px;min-width:0;line-height:1.05;overflow-wrap:anywhere}",
        ".platform-feature-bullet{display:block;flex:0 0 8px;width:8px;height:8px;margin-top:3px;border-radius:50%;background:#2563eb}",
        ".platform-report-table td[data-label='Platform']{text-align:center;min-width:150px}",
        ".platform-report-table td[data-label='Platform'] strong{display:block;font-size:18px;font-weight:800;line-height:1.35;text-align:center}",
        ".platform-report-table td[data-label='Last 24 H. Posts'],.platform-report-table td[data-label='Last 24 H. Authors']{font-size:26px;font-weight:700;line-height:1.2;text-align:center}",
        ".platform-report-table td[data-label='Type']{text-align:center;min-width:90px}",
        ".platform-report-table img{max-width:84px}",
        "@media(max-width:680px){.platform-report-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:12px 0}.platform-report-table{width:max-content;min-width:1160px;table-layout:auto}.platform-report-table th{position:sticky;top:0;white-space:normal}.platform-report-table td{white-space:normal;overflow-wrap:anywhere}.platform-report-table td[data-label='Platform']{min-width:150px}.platform-report-table td[data-label='Features'],.platform-report-table td[data-label='Developer(s)'],.platform-report-table td[data-label='Curator(s)']{min-width:180px}}",
        "</style>",
        "<div style='max-width:1100px;margin:0 auto;color:#263445;font-family:Arial,sans-serif;line-height:1.6;'>",
        "<div style='margin:16px 0 18px;padding:16px 18px;background:#e8f4ff;border:1px solid #b9dcf5;border-radius:12px;color:#20364d;'>",
        "<h3 style='margin:0 0 10px;color:#174b78;font-size:18px;line-height:1.35;'>What is a Steem Platform?</h3>",
        "<p style='margin:0 0 10px;text-align:left;'>A Steem platform is a web-based or native application—whether general-purpose or specialized—that allows a user (a creator) to produce and publish content, such as text, images, and videos, on the Steem blockchain.</p>",
        "<p style='margin:0;text-align:left;'>Steem platforms offer a variety of standard features for creating and publishing content on the Steem blockchain; developers adapt and expand upon these features within their respective platforms to suit the specific needs of their users.</p>",
        "</div>",
        "<h1 translate='no' style='margin:24px 0 16px;color:#174b78;font-size:32px;line-height:1.25;font-weight:800;text-align:center;'>📊 Steem Platforms Statistics</h1>",
        "<div class='platform-report-wrap' style='display:block;width:100%;max-width:100%;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;margin:16px 0;'>" +
        "<table class='platform-report-table' style='width:1160px;min-width:1160px;max-width:none;table-layout:fixed;border-collapse:collapse;font:13px/1.5 Arial,sans-serif;color:#263445;'>" +
        "<thead><tr>",
        "<th style='width:55px;min-width:55px;padding:9px 6px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Rank</th>" +
        "<th style='width:160px;min-width:160px;padding:9px 7px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Platform</th>" +
        "<th style='width:95px;min-width:95px;padding:9px 6px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Last 24 H. Posts</th>" +
        "<th style='width:105px;min-width:105px;padding:9px 6px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Last 24 H. Authors</th>" +
        "<th style='width:120px;min-width:120px;padding:9px 6px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Type</th>" +
        "<th style='width:210px;min-width:210px;padding:9px 7px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Features</th>" +
        "<th style='width:205px;min-width:205px;padding:9px 7px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Developer(s)</th>" +
        "<th style='width:205px;min-width:205px;padding:9px 7px;border:1px solid #cbd5e1;background:#eaf0f7;text-align:center;'>Curator(s)</th>",
        "</tr></thead><tbody>" + rows + "</tbody></table></div>",
        "<table class='platform-analysis-card' width='100%' cellpadding='0' cellspacing='0' border='0' bgcolor='#e8f4ff' style='width:100%;margin:20px 0;border:1px solid #b9dcf5;border-collapse:separate;border-spacing:0;background-color:#e8f4ff;color:#20364d;'>" +
        "<tr><td bgcolor='#e8f4ff' style='padding:22px 24px;background-color:#e8f4ff;color:#20364d;text-align:left;'>" +
        "<h2 translate='no' style='margin:0 0 14px;color:#174b78;font-size:28px;line-height:1.25;font-weight:700;text-align:left;'>Steem Platforms Analysis</h2>" +
        "<p style='margin:0;min-height:90px;color:#20364d;text-align:left;'>&nbsp;</p>" +
        "</td></tr></table>",
        "<p><strong>Reporting period:</strong> " + esc(dateTime(start)) + " – " + esc(dateTime(end)) + "</p>",
        "<p style='text-align:center;font-size:12px;color:#667085;'>© This statistical report is generated &amp; published by <a href='https://do2earn.dev' target='_blank' rel='noopener noreferrer'>Do2Earn</a></p>",
        "</div>"
      ].join("\n");
      setProgress(92, "Preparing the report content and selected language…");
      const translatedHtml = await translateReportHtml(reportHtml, language, [], (done, total) =>
        setProgress(92 + Math.round(done / Math.max(1, total) * 6), "Translating report text (" + done + "/" + total + ")…")
      );
      titleBox.value = "🌐 Steem Platforms | 📄Statistical Report | 📆 " + dateLabel;
      editor.value = optimizeReportHtml(translatedHtml);
      tagsBox.value = "#steemit #steempro #steemx #speem #steemone #steemspace #cur8 #blazedit #worldbites #sp-sreport";
      $("reportEditorSection").hidden = false;
      copyBtn.disabled = utf8Bytes(editor.value) > MAX_BYTES;
      previewBtn.disabled = false;
      updateSizeMeter();
      const totalPosts = platforms.reduce((sum, item) => sum + Number(item.posts || 0), 0);
      const audit = report.diagnostics || null;
      const auditSummary = audit
        ? " Feed audit: " + fmt(audit.in_window_rows) + " rows in window; " +
          fmt(audit.root_posts) + " root posts; " + fmt(audit.replies) + " replies; " +
          fmt(audit.missing_app_rows) + " rows without app; " +
          fmt(audit.invalid_metadata_rows) + " missing/invalid metadata; parent_author column " +
          (audit.parent_author_column_available ? "available" : "unavailable") + ". " +
          "Platform root/reply breakdown: " +
          (audit.platforms || []).map(item =>
            String(item.name || "Platform") + " " + fmt(item.root_posts) + "/" + fmt(item.replies) +
            (Number(item.unknown_parent_type || 0) ? "/" + fmt(item.unknown_parent_type) + " unknown" : "")
          ).join("; ") + ". " +
          "App IDs: " + (audit.apps || []).map(item =>
            String(item.app || "unknown") + "=" + fmt(item.rows) +
            " (" + fmt(item.root_posts) + " root, " + fmt(item.replies) + " replies)" +
            (item.platform ? " → " + item.platform : " → unmatched")
          ).join("; ") + ". " +
          "Speem sample rows: " + ((audit.speem_samples || []).map(item =>
            "@" + String(item.author || "unknown") + "/" + String(item.permlink || "unknown") +
            " [" + String(item.content_type || "unknown") + "; app=" + String(item.app || "missing") + "]"
          ).join("; ") || "none") + ". " +
          (audit.reference_speem_post
            ? "Reference Speem post (@aviral123): " + String(audit.reference_speem_post.status || "unknown") +
              (audit.reference_speem_post.created ? "; created " + String(audit.reference_speem_post.created) : "") +
              (audit.reference_speem_post.app ? "; app=" + String(audit.reference_speem_post.app) : "") +
              (audit.reference_speem_post.in_reporting_window === true ? "; inside 24h window" : audit.reference_speem_post.in_reporting_window === false ? "; outside 24h window" : "") +
              (audit.reference_speem_post.present_in_active_feed === true ? "; present in active feed" : audit.reference_speem_post.present_in_active_feed === false ? "; absent from active feed" : "") +
              (audit.reference_speem_post.present_with_speem_app === true ? "; active-feed app ID is Speem" : audit.reference_speem_post.present_with_speem_app === false ? "; active-feed app ID is not Speem" : "") +
              (audit.reference_speem_post.present_in_content_scan === true ? "; found in created-post scan" : audit.reference_speem_post.present_in_content_scan === false ? "; not found in created-post scan" : "") +
              (audit.reference_speem_post.content_scan_attribution
                ? "; content attribution=" + String(audit.reference_speem_post.content_scan_attribution.attribution_status || "unknown") +
                  "; evidence=" + String(audit.reference_speem_post.content_scan_attribution.evidence_method || "none") +
                  "; app signals=" + ((audit.reference_speem_post.content_scan_attribution.app_platforms || []).join(", ") || "—") +
                  "; other JSON signals=" + ((audit.reference_speem_post.content_scan_attribution.metadata_platforms || []).join(", ") || "—") +
                  "; body mentions=" + ((audit.reference_speem_post.content_scan_attribution.body_platforms || []).join(", ") || "—") +
                  "; explicit publisher markers=" + ((audit.reference_speem_post.content_scan_attribution.body_publisher_platforms || []).join(", ") || "—")
                : "") + "."
            : "Reference Speem post audit unavailable.")
        : " Feed audit diagnostics were not returned by the Worker.";
      const attribution = audit.content_attribution || null;
      const attributionSummary = attribution
        ? " Main report attribution: " + String(attribution.method || "combined PID signals") +
          "; body column " + (attribution.body_signal_available ? "available" : "unavailable") +
          "; conflicts excluded=" + fmt(attribution.conflicts_excluded) +
          "; ambiguous rows excluded=" + fmt(attribution.ambiguous_rows_excluded) +
          "; unmatched=" + fmt(attribution.unmatched_rows) +
          "; duplicate rows skipped=" + fmt(attribution.duplicate_posts_skipped) + "."
        : " Main report attribution diagnostics were not returned by the Worker.";
      const contentAudit = audit.content_signal_audit || null;
      const contentAuditSummary = contentAudit
        ? " Content PID audit (" + String(contentAudit.status || "unknown") + "): " +
          fmt(contentAudit.in_window_rows) + " posts in window from " + String(contentAudit.source || "unknown") +
          "; " + (contentAudit.complete_24h_scan ? "24-hour scan complete" : "24-hour scan incomplete") +
          "; pages=" + fmt(contentAudit.pages) + "; scanned=" + fmt(contentAudit.scanned_rows) + ". " +
          "Content attribution categories: " +
          "attributed=" + fmt(contentAudit.attribution_summary?.attributed) +
          ", conflicts=" + fmt(contentAudit.attribution_summary?.conflicts) +
          ", ambiguous=" + fmt(contentAudit.attribution_summary?.ambiguous) +
          ", unmatched=" + fmt(contentAudit.attribution_summary?.unmatched) +
          "; evidence sources: app=" + fmt(contentAudit.attribution_summary?.by_evidence?.json_metadata_app) +
          ", explicit body publisher marker=" + fmt(contentAudit.attribution_summary?.by_evidence?.body_publisher_marker) +
          ", other JSON metadata=" + fmt(contentAudit.attribution_summary?.by_evidence?.json_metadata_other) + ". " +
          "Per-platform app/other-JSON/body-mention/explicit-marker/combined matches: " +
          (contentAudit.platforms || []).map(item =>
            String(item.platform || "Platform") + " " + fmt(item.app_matches) + "/" +
            fmt(item.metadata_matches) + "/" + fmt(item.body_matches) + "/" +
            fmt(item.body_publisher_matches) + "/" + fmt(item.combined_matches) +
            (Number(item.conflicts || 0) ? " (" + fmt(item.conflicts) + " conflicts)" : "") +
            (Number(item.ambiguous || 0) ? " (" + fmt(item.ambiguous) + " ambiguous)" : "") +
            (Number(item.attributed || 0) ? " (" + fmt(item.attributed) + " attributable)" : "")
          ).join("; ") + ". " +
          "Content match examples: " + ((contentAudit.examples || []).map(item =>
            "@" + String(item.author || "unknown") + "/" + String(item.permlink || "unknown") +
            " [JSON: " + ((item.metadata_platforms || []).join(", ") || "—") +
            "; app: " + ((item.app_platforms || []).join(", ") || "—") +
            "; other JSON: " + ((item.metadata_platforms || []).join(", ") || "—") +
            "; body mentions: " + ((item.body_platforms || []).join(", ") || "—") +
            "; publisher marker: " + ((item.body_publisher_platforms || []).join(", ") || "—") +
            "; evidence: " + String(item.evidence_method || "none") +
            (item.conflict ? "; method conflict" : "") + (item.ambiguous ? "; multiple platform signals" : "") + "]"
          ).join("; ") || "none") + "."
        : " Content PID audit was not returned by the Worker.";
      $("reportResultSummary").textContent = platforms.length + " active platforms · " +
        fmt(totalPosts) + " matched unique posts · " + fmt(report.scanned_posts) +
        " active-feed rows scanned · coverage: " + String(report.coverage || "active feed") +
        " · reporting period: " + dateTime(start) + " – " + dateTime(end) + "." +
        auditSummary + attributionSummary +
        (attribution && attribution.supplemental_scan_applied
          ? " Supplemental created-post scan added " + fmt(attribution.supplemental_posts_added) +
            " unique posts; excluded " + fmt(attribution.supplemental_conflicts_excluded) +
            " conflicts, " + fmt(attribution.supplemental_ambiguous_excluded) +
            " ambiguous and " + fmt(attribution.supplemental_unmatched) + " unmatched rows; created-scan/active-feed overlaps=" +
            fmt(attribution.created_scan_feed_overlaps) + "; new candidates=" +
            fmt(attribution.created_scan_new_candidates) + "."
          : " Supplemental created-post scan was not applied; active-feed counts only.") +
        contentAuditSummary;
      setProgress(100, "Steem Platforms report generated. Review and edit the HTML before publishing.", "ok");
    } catch (error) {
      const messages = {
        ADMIN_NOT_AUTHORIZED: "Log in as @do2earn before generating a report.",
        POSTING_KEY_EMPTY: "Enter the Posting Key for @do2earn to sign this report.",
        KEYCHAIN_API_UNAVAILABLE: "Steem Keychain is not available. Check the extension or choose Posting Key.",
        KEYCHAIN_SIGNATURE_REJECTED: "The Keychain signing request was rejected or cancelled.",
        ADMIN_SIGNATURE_INVALID: "The Worker could not verify the @do2earn signature.",
        ADMIN_REQUEST_REPLAYED: "This signed request has already been used. Generate a new report request.",
        STEEMWORLD_SCAN_LIMIT_REACHED: "The feed scan reached its safety limit. No database statistics were changed.",
        STEEMWORLD_INVALID_RESPONSE: "SteemWorld returned an invalid response. No database statistics were changed.",
        PLATFORM_DATABASE_READBACK_INCOMPLETE: "The scan completed, but the saved platform records could not all be read back from D1."
      };
      const message = messages[error.message] || error.message || "Steem Platforms report generation failed.";
      setProgress(progressBar.value, message, "error");
    } finally {
      platformCreateBtn.disabled = false;
      setModeControlsDisabled(false);
      const signingKey = $("platformSigningKey");
      if (signingKey) signingKey.value = "";
    }
  });

  editor.addEventListener("input",() => {
    copyBtn.disabled = !editor.value.trim();
    previewBtn.disabled = !editor.value.trim();
    updateSizeMeter();
  });
  if (optimizeBtn) optimizeBtn.addEventListener("click", optimizeCurrentReport);
  titleBox.addEventListener("input",() => {
    // The report title is kept in its own field and is not inserted into the report body.
  });
  previewBtn.addEventListener("click",showPreview);
  $("copyTitleBtn").addEventListener("click",() => copyTextBox(titleBox,"Report title"));
  $("copyEditorBtn").addEventListener("click",() => copyTextBox(editor,"Report content"));
  $("copyTagsBtn").addEventListener("click",() => copyTextBox(tagsBox,"Report tags"));
  window.sgReportsBuilderReady = true;
  reportStatus.textContent = "Generator ready. Press Generate Daily Report to begin.";
  reportStatus.className = "status ok";
})();
