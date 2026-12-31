// Golden Compass: the fixed part of the page (its parts, headings and the explaining texts); view.ts fills the places marked data-draw.
export const MARKUP = `<div class="gc-row gc-strat" id="strategy" aria-label="Strategy">
  <button type="button" class="gc-btn gc-on" data-product="grid">Golden<br>Grid</button>
  <button type="button" class="gc-btn" data-product="signals">Golden<br>Signals</button>
  <button type="button" class="gc-btn" data-product="harvest">Golden<br>Harvest</button>
  <button type="button" class="gc-btn" data-product="breakout">Golden<br>Breakout</button>
</div>
<div class="gc-card gc-top" id="menu">
  <img alt="Alexior" data-logo src="/brand/alexior_logo_on_light.png">
  <div class="gc-nav"><button type="button" class="gc-btn" data-move="-1" aria-label="Earlier">‹</button><label class="gc-fld gc-date" for="gc-day"><b data-draw="plabel">—</b><input id="gc-day" aria-label="Date" type="date" min="2026-10-26" data-draw="daypick"></label><button type="button" class="gc-btn" data-move="1" aria-label="Later">›</button></div>
  <div class="gc-span"><button type="button" class="gc-btn" data-span="today">Today</button><button type="button" class="gc-btn" data-span="day">Day</button><button type="button" class="gc-btn" data-span="week">Week</button><button type="button" class="gc-btn" data-span="month">Month</button><button type="button" class="gc-btn" data-span="all">All</button></div>
</div>
<div class="gc-row gc-tabs" id="parts" aria-label="Parts of the report">
  <button type="button" class="gc-btn gc-on" data-tab="overview" data-main="overview">Overview</button>
  <button type="button" class="gc-btn" data-tab="report" data-main="report">Report</button>
  <button type="button" class="gc-btn" data-tab="works" data-main="works">What works</button>
  <button type="button" class="gc-btn" data-tab="skips" data-main="skips">Rules</button>
  <button type="button" class="gc-btn" data-tab="tests" data-main="tests">Tests</button>
</div>
<div class="gc-subs" data-subs="overview"><button type="button" class="gc-btn gc-on" data-tab="overview">Summary</button><button type="button" class="gc-btn" data-tab="calendar">Calendar</button><button type="button" class="gc-btn" data-tab="charts">Charts</button></div>
<div class="gc-subs" data-subs="report" hidden><button type="button" class="gc-btn gc-on" data-tab="report">Results</button><button type="button" class="gc-btn" data-tab="check">Check</button><button type="button" class="gc-btn" data-tab="zones">Zones</button><button type="button" class="gc-btn" data-tab="findings">Findings</button></div>
<div class="gc-subs" data-subs="skips" hidden><button type="button" class="gc-btn gc-on" data-tab="skips">Skips</button><button type="button" class="gc-btn" data-tab="switches">Switches</button></div>


<section class="gc-sec" id="overview">
<div class="gc-h"><h2><span>How is <span data-draw="sname">—</span> doing?</span></h2><button type="button" class="gc-lite gc-theme" data-theme-flip aria-label="Dark or light view">☾</button></div>
<div class="gc-card"><p class="gc-say" data-draw="headline">—</p></div>
<p class="gc-mute" data-for="grid">Every zone the team marks, at page lots, every day with the switches of now and the Side stop off. A skipped zone has only a rough estimate.</p>
<p class="gc-mute" data-for="signals" hidden>Taken: the signal was sent, at the lot of its tier. Skipped: the M15 filter or Wait for the retracement held it back, with its real exit. The three test lists are not counted here.</p>
<p class="gc-mute" data-for="harvest" hidden>Golden Grid zones, signals, tests and breakouts, at Harvest's own lots. Skipped: a Golden Grid zone that Harvest did not trade, at the lot Harvest would have given it. Its money is a rough estimate.</p>
<p class="gc-mute" data-for="breakout" hidden>Taken: five points or more and the H1 trend on its side, $500 at the first stop. Skipped: a breakout that did not qualify, with its real exit.</p>
<button type="button" class="gc-btn" data-tab="check">The total check: <span data-draw="checkline">—</span></button>
<p class="gc-mute">Gold <b data-draw="gold">—</b> at <span data-draw="gold_at">—</span> PKT. Press Open for the full report of that day, week or month.</p>
<div class="gc-card"><h3>The four side by side</h3><p class="gc-warn" style="margin-bottom:10px">Four accounts, mostly the same trades. Do not add them up. Golden Signals and Golden Harvest trade Golden Grid zones again, and Golden Harvest also trades the signals and the breakouts.</p><p class="gc-mute" style="margin-bottom:8px">Up to the last closed day. Press a name to open it.</p><table class="gc-four"><thead><tr><th>Strategy</th><th class="num"><span data-draw="lastday">—</span></th><th class="num">This week</th><th class="num">Since 26 Oct</th></tr></thead><tbody data-draw="four"></tbody></table><p class="gc-mute" style="margin-top:8px">Do not compare the dollars either: each strategy has its own lots and its own account. Compare the share won and the days lost.</p></div>
<div class="gc-ovs" data-draw="overview"></div>
<div class="gc-card"><details><summary>What the words mean</summary>
<p><b>Zone:</b> one entry of a play at a marked zone. The same zone on two charts counts twice.</p>
<p><b>Taken:</b> the rules let the trade through. <b>Skipped:</b> a rule or the script kept it out. Its money is what it would have made, an estimate.</p>
<p><b>Won / lost:</b> number of winners and losers, then the win rate. Zones without a result are left out.</p>
<p><b>Profit factor:</b> money won for each dollar lost. Above 1 makes money.</p>
<p><b>Really traded:</b> the result with the switches as they stood at the time.</p>
<p><b>Never entered:</b> a skipped zone whose order was never filled, so it has no result.</p>
<p><b>Money:</b> page lots, Golden Map exit, after $17 a lot. Taken and skipped are worked out for every day with the switches that are on now, as on the strategy's page; on Golden Grid the Side stop counts as off on every day.</p>
<p><b>Trading day:</b> it ends at 17:00 New York, which is 03:00 PKT in winter and 02:00 PKT in summer. All times are PKT. A zone counts on the trading day of its entry, as on the dashboard's day card. The list of days in the dashboard's Results goes by the day a trade closed, so single days differ there; the totals are the same.</p></details></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="report" hidden>
<div class="gc-h"><h2><span data-draw="plabel">—</span><span class="gc-chip" data-draw="sname">—</span></h2></div>
<div class="gc-row gc-c4"><div class="gc-tile"><span>Taken</span><span class="gc-big" data-draw="x_taken">—</span><span class="gc-sub" data-draw="n_taken">—</span><span class="gc-sub" data-draw="w_taken">—</span><span class="gc-sub" data-draw="b_taken">—</span><span class="gc-sub" data-draw="v_taken">—</span></div><div class="gc-tile"><span>Skipped</span><span class="gc-big" data-draw="x_skipped">—</span><span class="gc-sub" data-draw="n_skipped">—</span><span class="gc-sub" data-draw="w_skipped">—</span><span class="gc-sub" data-draw="b_skipped">—</span><span class="gc-sub" data-draw="v_skipped">—</span></div><div class="gc-tile"><span>Really traded</span><span class="gc-big" data-draw="b_usd">—</span><span class="gc-sub"><span data-draw="b_n">—</span> trades</span><span class="gc-sub">switches as they stood</span></div><div class="gc-tile"><span>All zones</span><span class="gc-big" data-draw="a_n">—</span><span class="gc-sub"><span data-draw="a_t">—</span> taken</span><span class="gc-sub"><span data-draw="a_s">—</span> skipped</span><span class="gc-sub"><span data-draw="a_o">—</span> never entered</span></div><div class="gc-tile"><span>Profit factor</span><span class="gc-big" data-draw="r_pf">—</span><span class="gc-sub" data-draw="r_pfs">—</span></div><div class="gc-tile"><span>Average win / loss</span><span class="gc-big" style="font-size:18px;line-height:1.6" data-draw="r_avg">—</span><span class="gc-sub" data-draw="r_avgs">—</span></div><div class="gc-tile"><span>Best play</span><span class="gc-big" data-draw="r_best">—</span><span class="gc-sub" data-draw="r_bests">—</span></div><div class="gc-tile"><span>Worst play</span><span class="gc-big" data-draw="r_worst">—</span><span class="gc-sub" data-draw="r_worsts">—</span></div></div>
<p class="gc-mute">The same zone on two charts counts twice. <span data-draw="skipkind">—</span></p>
<div class="gc-card"><h3>The account on the way</h3><p class="gc-mute" style="margin-bottom:10px">As really traded, with open trades counted minute by minute.</p><div class="gc-row gc-c4 gc-falls" data-draw="falls"></div></div>
<div class="gc-card"><h3>Running total, by <span data-draw="bucket">—</span></h3>
<p class="gc-key"><span><i style="background:var(--gold)"></i>Taken zones</span><span><i style="background:var(--mute)"></i>Skipped zones, had they been taken</span></p>
<div class="gc-plot" data-draw="p_curve"></div>
<h3 style="margin-top:16px">Taken zones, by <span data-draw="bucket">—</span></h3><div class="gc-plot" data-draw="p_bars"></div></div>
<div class="gc-row gc-c2"><button type="button" class="gc-btn gc-on" data-seg="a" data-v="total">Beside: since 26 Oct</button><button type="button" class="gc-btn" data-seg="a" data-v="avg">Beside: average</button></div>
<div class="gc-two">
<div class="gc-card"><h3>Taken zones</h3><table><thead><tr><th>Play</th><th class="num"><span data-draw="plabel">—</span></th><th class="num"><span data-draw="beside">—</span></th></tr></thead><tbody data-draw="t_takenlist"></tbody></table></div>
<div class="gc-card"><h3>Skipped zones</h3><table><thead><tr><th>Play</th><th class="num"><span data-draw="plabel">—</span></th><th class="num"><span data-draw="beside">—</span></th></tr></thead><tbody data-draw="t_skippedlist"></tbody></table></div>
</div>
<div class="gc-card" data-parts hidden><h3>Where it comes from</h3><table><thead><tr><th>Part</th><th class="num"><span data-draw="plabel">—</span></th><th class="num">Since 26 Oct</th></tr></thead><tbody data-draw="partlist"></tbody></table></div>
<p class="gc-mute">Each zone counts once for each chart and play. Won / lost and the win rate count zones with a result. For a skipped zone the money is what it would have made. On Golden Grid and Golden Harvest it comes from the site's plain exit, so there it is a rough guide, marked "estimate" in the list of zones. A skipped zone was never traded and does not show among the open trades on the site.</p>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="calendar" hidden>
<div class="gc-h"><h2>Calendar<span class="gc-chip" data-draw="sname">—</span></h2></div>
<p class="gc-mute">What was really traded on each day, and in the week on the right. Green made money, red lost money. Press a day or a week to open its report.</p>
<div class="gc-ovs" data-draw="calendars"></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="charts" hidden>
<div class="gc-h"><h2>Charts<span class="gc-chip" data-draw="sname">—</span></h2></div>
<p class="gc-mute">Day by day, week by week or month by month, since 26 October.</p><div class="gc-row gc-c3"><button type="button" class="gc-btn gc-on" data-seg="c" data-v="day">Day by day</button><button type="button" class="gc-btn" data-seg="c" data-v="week">Week by week</button><button type="button" class="gc-btn" data-seg="c" data-v="month">Month by month</button></div>
<div class="gc-card"><h3>Taken zones</h3><div class="gc-plot" data-draw="c_taken"></div></div>
<div class="gc-card"><h3>Skipped zones, had they been taken</h3><div class="gc-plot" data-draw="c_skipped"></div></div>
<div class="gc-card"><h3>Win rate of the taken zones</h3><div class="gc-plot" data-draw="c_win"></div></div>
<div class="gc-card"><h3>Running total</h3><p class="gc-key"><span><i style="background:var(--gold)"></i>Taken zones</span><span><i style="background:var(--mute)"></i>Skipped zones, had they been taken</span></p><div class="gc-plot" data-draw="c_curve"></div></div>
<div class="gc-card"><h3>All of them, newest first</h3><table><thead><tr><th>Press to open</th><th class="num">Taken</th><th class="num">Skipped</th></tr></thead><tbody data-draw="c_list"></tbody></table></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="works" hidden>
<div class="gc-h"><h2>What works, what does not<span class="gc-chip" data-draw="sname">—</span></h2></div>
<p class="gc-mute">Which plays, charts and hours earn, and which cost.</p><div class="gc-row"><div class="gc-row gc-c2"><button type="button" class="gc-btn gc-on" data-seg="p" data-v="all">Since 26 Oct</button><button type="button" class="gc-btn" data-seg="p" data-v="sel"><span data-draw="plabel">—</span></button></div><div class="gc-row gc-c2"><button type="button" class="gc-btn gc-on" data-seg="k" data-v="taken">Taken zones</button><button type="button" class="gc-btn" data-seg="k" data-v="skipped">Skipped zones</button></div><div class="gc-row gc-c3"><button type="button" class="gc-btn gc-on" data-seg="s" data-v="">Sells and buys</button><button type="button" class="gc-btn" data-seg="s" data-v="sell">Sells</button><button type="button" class="gc-btn" data-seg="s" data-v="buy">Buys</button></div></div>
<div class="gc-two"><div class="gc-card"><h3>Best combinations</h3><div class="gc-bars" data-draw="best"></div></div><div class="gc-card"><h3>Worst combinations</h3><div class="gc-bars" data-draw="worst"></div></div></div>
<p class="gc-mute">A combination is play, side and chart. Only those with enough zones count: 10 in a week, 30 in a month or more. One day has no list: the five best of a day were in profit the next day no more often than the others. The top of a list always looks better than it is, so test it before it becomes a rule.</p>
<div class="gc-card"><h3>By play</h3><div class="gc-bars" data-draw="plays"></div></div><div class="gc-row gc-c3"><button type="button" class="gc-btn gc-on" data-seg="m" data-v="usd">Money</button><button type="button" class="gc-btn" data-seg="m" data-v="win">Win rate</button><button type="button" class="gc-btn" data-seg="m" data-v="per">Per zone</button></div>
<div class="gc-two"><div class="gc-card"><h3><span data-draw="byhead">—</span></h3><table class="gc-heat" data-draw="hchart"></table></div><div class="gc-card"><h3>By time of entry, PKT</h3><div class="gc-row gc-c2" style="margin-bottom:10px"><button type="button" class="gc-btn gc-on" data-seg="h" data-v="parts">Parts of the day</button><button type="button" class="gc-btn" data-seg="h" data-v="all">Every hour</button></div><table class="gc-heat" data-draw="hhour"></table></div></div>
<p class="gc-mute">Green made money, red lost money, and a stronger colour means more. The colour always follows the money, also when the win rate shows.</p>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="skips" hidden>
<div class="gc-h"><h2>Why zones were skipped<span class="gc-chip"><span data-draw="plabel">—</span></span></h2></div><p class="gc-mute"><b>Saved:</b> the zones the rule kept out would have lost money. <b>Cost:</b> they would have made money. On Golden Grid and Golden Harvest the site only has a plain exit for a skipped zone, so there these are a rough guide.</p><div class="gc-row gc-c2"><button type="button" class="gc-btn gc-on" data-seg="r" data-v="d"><span data-draw="plabel">—</span></button><button type="button" class="gc-btn" data-seg="r" data-v="s">Since 26 Oct</button></div>
<div class="gc-card"><h3>What each rule saved or cost</h3><div class="gc-bars" data-draw="rulebars"></div></div>
<div class="gc-two"><div class="gc-card"><h3>Refused by a rule</h3><table><thead><tr><th>Rule</th><th class="num"><span data-draw="plabel">—</span></th><th class="num">Since 26 Oct</th></tr></thead><tbody data-draw="r_rule"></tbody></table></div>
<div class="gc-card"><h3>Not traded by the script</h3><table><thead><tr><th>Rule</th><th class="num"><span data-draw="plabel">—</span></th><th class="num">Since 26 Oct</th></tr></thead><tbody data-draw="r_script"></tbody></table></div></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="switches" hidden>
<div class="gc-h"><h2>Switches<span class="gc-chip" data-draw="sname">—</span></h2></div>
<div class="gc-row gc-c3"><button type="button" class="gc-btn gc-on" data-state="">All</button><button type="button" class="gc-btn" data-state="on">On</button><button type="button" class="gc-btn" data-state="off">Off</button></div>
<p class="gc-warn" data-draw="swwait">—</p>
<p class="gc-warn" data-draw="changenote">—</p>
<div class="gc-card"><h3>What each switch makes or costs</h3><div class="gc-row gc-c2"><button type="button" class="gc-btn gc-on" data-seg="w" data-v="today"><span data-draw="plabel">—</span></button><button type="button" class="gc-btn" data-seg="w" data-v="since">Since 26 Oct</button></div><div class="gc-bars" style="margin-top:12px" data-draw="swbars"></div></div>
<p class="gc-mute">The money is the total with the switch on minus the total without it: green, the switch earns money; red, it costs money. Skipped: trades the switch kept out. Taken: trades it let in. Changed: the same trade with another lot or exit. These are the figures of the dashboard's switch cards: the whole strategy with only this switch another way, at the lots of its account card (Ladder). So they do not add up with the zones above, which are at page lots.</p>
<div class="gc-sws" data-draw="cards"></div>
<div class="gc-card"><h3>No effect since 26 October</h3><p class="gc-mute" data-draw="idle">—</p></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="check" hidden>
<div class="gc-h"><h2>The total check<span class="gc-chip" data-draw="sname">—</span></h2></div>
<p class="gc-warn" data-draw="checkday">—</p>
<div class="gc-card"><p class="gc-say" data-draw="checksum">—</p></div>
<div class="gc-card"><span class="gc-tag gc-t1">Must be done</span><p class="gc-mute" style="margin-bottom:12px">Something is wrong or costs money every week. It needs a decision.</p><div class="gc-items" data-draw="ck_must"></div></div>
<div class="gc-card"><span class="gc-tag gc-t2">Consider</span><p class="gc-mute" style="margin-bottom:12px">It looks better than what we do now. Test it on the older years before anything is changed.</p><div class="gc-items" data-draw="ck_maybe"></div></div>
<div class="gc-card"><span class="gc-tag gc-t3">Watch</span><p class="gc-mute" style="margin-bottom:12px">Weak spots that are still too small or too unsteady to act on.</p><div class="gc-items" data-draw="ck_watch"></div></div>
<div class="gc-card"><span class="gc-tag gc-t4">Works</span><p class="gc-mute" style="margin-bottom:12px">It earns its place. Leave it as it is.</p><div class="gc-items" data-draw="ck_good"></div></div>
<div class="gc-card"><details><summary>How the check decides</summary>
<p>It goes through every zone of the chosen strategy since 26 October, taken and skipped, and every switch of it. Losing days and weeks count what was really traded. It looks at the whole time up to today. After each close the result is kept with its day: when an earlier day is chosen, the check shows as it was that evening.</p>
<p><b>Must be done:</b> a losing week, two losing days in a row, a play and side that lost on three days in a row and more than $1,000, a switch that is on and has cost more than $1,000, a switch that is not yet in the position we decided, or missing data.</p>
<p><b>Consider:</b> a play and side on one chart, in one hour or under one skip rule, with at least 30 zones on 8 days, $500 or more, the same sign in 6 of 10 weeks, and a day-by-day result at least twice its usual error. Also a switch that is off and would have made $5,000 or more.</p>
<p><b>By luck:</b> the check turns the sign of whole days at random, 100 times, and counts how many combinations would then pass. If luck alone gives as many as we found, a finding is only a lead.</p>
<p>The money of a skipped zone is an estimate on Golden Grid and Golden Harvest, because the site only has a plain exit for it. The switch figures are those of the dashboard's switch cards, at the lots of the account card (Ladder), as if each switch had stood that way since 26 October.</p></details></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="zones" hidden>
<div class="gc-h"><h2>Every zone<span class="gc-chip"><span data-draw="plabel">—</span></span></h2></div>
<p class="gc-mute">The full list, newest first.</p><div class="gc-row gc-c4"><label class="gc-fld" for="gc-status"><span>Zones</span><select id="gc-status"><option value="">All</option><option value="Taken">Taken</option><option value="Skipped">Skipped, all</option><option value="Refused by a rule">Refused by a rule</option><option value="Not traded by the script">Not traded by the script</option></select></label><label class="gc-fld" for="gc-play"><span>Play</span><select id="gc-play" data-draw="playpick"></select></label><label class="gc-fld" for="gc-side"><span>Side</span><select id="gc-side"><option value="">All</option><option value="sell">Sell</option><option value="buy">Buy</option></select></label><label class="gc-fld" for="gc-res"><span>Result</span><select id="gc-res"><option value="">All</option><option value="win">Winners</option><option value="loss">Losers</option><option value="none">No result yet</option></select></label></div>
<p class="gc-mute"><b data-draw="shown">—</b> zones, newest first, together <b data-draw="shown_usd">—</b>.</p>
<div class="gc-card"><table><thead><tr><th>Time</th><th>Zone</th><th class="num">Result</th></tr></thead><tbody data-draw="zonelist"></tbody></table></div>
<button type="button" class="gc-btn" id="more">Show 200 more</button>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="tests" hidden>
<div class="gc-h"><h2>Our tests</h2></div><p class="gc-mute">Each card is one idea we tested. The gold box is the ten weeks of team zones, the others are older years on our own zones. Green helped, red hurt. An idea is only good when it helps in the older years and in the ten weeks.</p>
<div class="gc-sws" data-draw="testcards"></div>
<div data-draw="testform"></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>

<section class="gc-sec" id="findings" hidden>
<div class="gc-h"><h2>Findings</h2></div>
<p class="gc-mute">What we learned, written after the close.</p><div class="gc-card"><p id="nonote" hidden>The team's report for this day is not in yet.</p><div data-draw="note">—</div></div>
<div data-draw="noteform"></div>
<button type="button" class="gc-btn" data-menu>Back to the top</button>
</section>`;
