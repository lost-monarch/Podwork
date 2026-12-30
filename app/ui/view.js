// The window's layout. app.js works out every value in "v".
const view = (html, v) => html`<div class="app">
<header style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:10px 18px;background:#0b5d63;color:#fff">
  <h1 style="font-size:16px;font-weight:650">Podwork</h1>
  <nav aria-label="Sections" style="display:flex;gap:4px;margin:0 auto">
    ${v.tabs.map((t) => html`<button onClick=${t.go} aria-pressed=${t.on} style="height:32px;padding:0 16px;border:0;border-radius:7px;font-weight:600;background:${t.bg};color:${t.fg}">${t.label}</button>`)}
  </nav>
  <button onClick=${v.app.check} disabled=${v.app.checking} style="background:none;border:0;color:#fff;font-size:13px;text-align:right;padding:4px">Version ${v.app.version}<span style="display:block;text-decoration:underline">${v.app.checking ? 'Checking…' : 'Check for updates'}</span></button>
</header>
${v.app.bar ? html`<div role="region" aria-label="Update" style="background:#e3eff0;border-bottom:1px solid #cfd8d7;padding:10px 18px">
  <div class="r"><strong style="font-weight:600">${v.app.bar.text}</strong>${v.app.bar.has ? html`<button class="l" onClick=${v.app.bar.tog}>${v.app.bar.more}</button>` : null}<span class="m" style="flex:1 1 200px">Your settings and jobs stay, and jobs on the PC keep running.</span><button class="b p" id="update" onClick=${v.app.bar.go} disabled=${v.app.bar.run}>${v.app.bar.btn}</button></div>
  ${v.app.bar.notes ? html`<p style="white-space:pre-wrap;margin-top:8px;max-height:200px;overflow:auto">${v.app.bar.notes}</p>` : null}
  ${v.app.bar.err ? html`<p class="msg err" role="alert" style="margin-top:8px">${v.app.bar.err}</p>` : null}
</div>` : null}

${v.isNew ? html`
<div class="panes">
  <section class="pane side" aria-label="Settings">
    <div class="s">
      <label><span class="k" style="display:block">Preset</span><select id="preset" value=${v.presetId} onChange=${v.pickPreset}>${v.presetOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select></label>
      <ol style="display:flex;flex-direction:column;gap:10px">
        ${v.steps.map((s) => html`
        <li style="display:flex;gap:10px"><span style="width:22px;height:22px;flex:none;border-radius:50%;background:#0b5d63;color:#fff;font-size:13px;font-weight:600;display:grid;place-items:center">${s.n}</span>
          <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px"><strong style="font-weight:600">${s.title}</strong>
          ${s.multi ? html`<span class="m">${s.from}</span>
            <select aria-label=${s.ml} value=${s.m} onChange=${s.setM}>${v.stepMeths.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select>
            ${s.own ? html`<select aria-label=${s.bl} value=${s.b} onChange=${s.setB}>${v.basisOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select>` : null}
          ` : null}</div></li>
        `)}
      </ol>
      ${v.isChain ? html`<p class="m">The chain stops and tells you if a step fails or the shape has an unexpected imaginary mode.</p>` : null}
      ${v.changed ? html`<div class="r"><span class="m">Changed from the preset.</span><button class="l" onClick=${v.saveAs}>Save as new preset</button></div>` : null}
    </div>
    <fieldset class="s"><legend class="h" style="float:left">Method</legend>
      <div class="two" style="gap:0 10px">${v.meths.map((o) => html`<label class="c"><input type="checkbox" id=${o.id} checked=${o.on} disabled=${o.off} onChange=${o.tog} />${o.t}</label>`)}</div>
      <label class="c" style="border-top:1px solid #dde3e2;padding-top:10px"><input type="checkbox" id="btest" checked=${v.test} onChange=${v.togTest} />Basis set convergence test</label>
      ${v.test ? html`<p class="m">One method, one job for each basis set you tick. The -3c methods have theirs built in, so they can’t be tested.</p>
        <div class="two" style="gap:0 10px">${v.tbases.map((o) => html`<label class="c"><input type="checkbox" id=${o.id} checked=${o.on} onChange=${o.tog} />${o.t}</label>`)}</div>
        ${v.testWarn ? html`<p class="msg warn">${v.testWarn}</p>` : null}
        ${v.canGeo ? html`<label><span class="k" style="display:block">Shape</span><select id="tgeo" value=${v.tgeo} onChange=${v.setTgeo}><option value="same">Same for every basis set</option><option value="opt">Optimize again with each one</option></select></label>` : null}
        <p class="m">${v.testNote}</p>` : null}
      <div class="two">${v.notTest ? html`<label><span class="k" style="display:block">${v.basisLabel}</span><select id="basis" value=${v.basis} onChange=${v.setBasis} disabled=${v.basisOff}>${v.basisOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select></label>` : null}
      <label><span class="k" style="display:block">Dispersion</span><select id="disp" value=${v.disp} onChange=${v.setDisp} disabled=${v.dispOff}><option value="D3BJ">D3BJ</option><option value="D4">D4</option><option value="">None</option></select></label></div>
      ${v.perMeth ? html`<div style="display:flex;flex-direction:column;gap:6px"><span class="k" style="margin:0">Basis set for each method</span>
        ${v.rows.map((o) => html`<label for=${o.id} style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:8px;align-items:center;min-height:32px"><span>${o.t}</span>${o.comp ? html`<span class="m">Built in</span>` : null}${o.pick ? html`<select id=${o.id} value=${o.v} onChange=${o.set}><option value="">${v.sharedOpt}</option>${v.basisOpts.map((b) => html`<option value=${b.v}>${b.t}</option>`)}</select>` : null}</label>`)}</div>` : null}
      ${v.builtin ? html`<p class="m">${v.builtin}</p>` : null}
    </fieldset>
    <fieldset class="s"><legend class="h" style="float:left">Solvent</legend>
      <div class="two" style="gap:0 10px">${v.solvs.map((o) => html`<label class="c"><input type="checkbox" id=${o.id} checked=${o.on} onChange=${o.tog} />${o.t}</label>`)}</div>
      <button class="l" onClick=${v.moreSolv}>${v.solvLabel}</button>
      <label><span class="k" style="display:block">Solvent model</span><select id="model" value=${v.model} onChange=${v.setModel}><option value="CPCM">CPCM</option><option value="SMD">SMD</option></select></label>
    </fieldset>
    <div class="s"><h2 class="h">Computer</h2>
      <div class="two"><label><span class="k" style="display:block">Cores</span><select id="cores" value=${v.cores} onChange=${v.setCores}><option value="1">1</option><option value="2">2</option><option value="4">4</option><option value="6">6</option><option value="8">8</option></select></label>
      <label><span class="k" style="display:block">Memory per core</span><select id="mem" value=${v.mem} onChange=${v.setMem}><option value="1000">1 GB</option><option value="2000">2 GB</option><option value="3000">3 GB</option><option value="4000">4 GB</option></select></label></div>
      ${v.rec ? html`<div class="r" style="align-items:flex-start"><p class="m" style="flex:1 1 150px"><strong style="font-weight:600;color:#17201f">${v.rec.text}</strong> ${v.rec.why}</p>${v.rec.on ? null : html`<button class="b" id="userec" onClick=${v.rec.go}>Use ${v.rec.n}</button>`}</div>` : null}
      <p class=${v.memCls}>${v.memText}</p>
      ${v.busy ? html`<div><p class=${v.busy.cls} id="busy">${v.busy.text}</p><button class="l" onClick=${v.busy.again} disabled=${v.busy.run}>${v.busy.run ? 'Checking…' : 'Check again'}</button></div>` : null}
    </div>
    <div class="s"><h2 class="h">Filing</h2>
      <label><span class="k" style="display:block">Project</span><input id="project" class="t" value=${v.project} onInput=${v.setProject} /></label>
      <label><span class="k" style="display:block">Note (optional)</span><input id="note" class="t" value=${v.note} onInput=${v.setNote} /></label>
    </div>
    <div class="s"><button class="l" onClick=${v.togAdv}>${v.advLabel}</button>
      ${v.adv ? html`
      <div class="two"><label><span class="k" style="display:block">SCF convergence</span><select id="scf" value=${v.scf} onChange=${v.setScf}><option value="">ORCA default</option><option value="TightSCF">TightSCF</option><option value="VeryTightSCF">VeryTightSCF</option></select></label>
      <label><span class="k" style="display:block">Grid</span><select id="grid" value=${v.grid} onChange=${v.setGrid}><option value="">ORCA default</option><option value="DefGrid1">DefGrid1</option><option value="DefGrid2">DefGrid2</option><option value="DefGrid3">DefGrid3</option></select></label></div>
      <label><span class="k" style="display:block">Excited states (TD-DFT)</span><select id="roots" value=${v.roots} onChange=${v.setRoots}><option value="5">5</option><option value="10">10</option><option value="20">20</option><option value="40">40</option></select></label>
      <label><span class="k" style="display:block">Extra keywords</span><input id="extra" class="t" placeholder="SlowConv" value=${v.extra} onInput=${v.setExtra} /></label>
      ` : null}</div>
  </section>

  <section class="mid" aria-label="Jobs" style="flex:1;min-width:0;display:flex;flex-direction:column">
    <div class="pane" style="flex:1">
      <div onDragOver=${v.dragOver} onDragLeave=${v.dragOut} onDrop=${v.drop} style="margin:18px;padding:18px;border:2px dashed ${v.dropLine};border-radius:12px;background:${v.dropBg};display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <strong style="font-size:16px;font-weight:650;flex:1 1 180px">Drop .xyz files here</strong>
        <input type="file" id="files" multiple accept=".xyz" ref=${v.fileRef} onChange=${v.browse} aria-label="Choose .xyz files" style="display:none" />
        <button class="b p" onClick=${v.openFiles}>Browse…</button>
        <button class="b" onClick=${v.addSample}>Add water, to test with</button>
      </div>
      ${v.fileErr ? html`<p class="msg err" role="alert" style="margin:0 18px 14px">${v.fileErr}</p>` : null}
      ${v.empty ? html`<p class="m" style="padding:30px 18px;text-align:center">No molecules yet. Each one you add becomes a job for every method and solvent you tick.</p>` : null}
      <ul>
      ${v.mols.map((m) => html`
      <li style="border-top:1px solid #cfd8d7;padding-bottom:6px">
        <div style="display:flex;align-items:center;gap:14px;padding:12px 18px;flex-wrap:wrap">
          <svg width="92" height="64" viewBox=${m.vb} aria-hidden="true" style="flex:none">${m.bonds.map((b) => html`<line x1=${b.a} y1=${b.b} x2=${b.c} y2=${b.d} stroke="#7d8a88" stroke-width=".2"></line>`)}${m.dots.map((d) => html`<circle cx=${d.x} cy=${d.y} r=${d.r} fill=${d.f} stroke="#33403e" stroke-width=".07"></circle>`)}</svg>
          <div style="flex:1 1 130px;min-width:0"><h3 style="font-size:16px;font-weight:650;overflow-wrap:anywhere">${m.name}</h3><p class="m">${m.formula}, ${m.count} atoms</p></div>
          <div style="display:flex;gap:10px;align-items:flex-end"><label style="width:70px"><span class="k" style="display:block">Charge</span><select value=${m.q} onChange=${m.setQ} id=${m.qid}>${v.charges.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select></label>
          <label style="width:108px"><span class="k" style="display:block">Multiplicity</span><select value=${m.mult} onChange=${m.setMult} id=${m.mid}><option value="1">1 singlet</option><option value="2">2 doublet</option><option value="3">3 triplet</option><option value="4">4 quartet</option><option value="5">5 quintet</option><option value="6">6 sextet</option></select></label>
          <button class="b" aria-label=${m.rmLabel} onClick=${m.rm}>Remove</button></div>
        </div>
        ${m.parts ? html`<div class="msg warn r" role="alert" style="margin:0 18px 10px"><span style="flex:1 1 100%">${m.parts.text}</span>${m.parts.acts.map((f) => html`<button class="b" onClick=${f.go}>${f.t}</button>`)}</div>` : null}
        ${m.bad ? html`<div class="msg err r" role="alert" style="margin:0 18px 10px"><span style="flex:1 1 220px">${m.bad}</span>${m.fixes.map((f) => html`<button class="b" onClick=${f.go}>${f.t}</button>`)}</div>` : null}
        <ul>${m.jobs.map((j) => html`
          <li class="job" style="background:${j.bg}"><input type="checkbox" aria-label=${j.incl} checked=${j.on} onChange=${j.tog} />
          <button onClick=${j.pick} aria-pressed=${j.sel} style="opacity:${j.op}"><span style="font-weight:600">${j.level}</span><span class="m" style="display:block">${j.solv}</span></button>
          ${j.tag ? html`<span class=${j.tagCls} style="border-radius:6px;padding:3px 8px;font-size:13px;white-space:nowrap">${j.tag}</span>` : null}</li>
        `)}</ul>
      </li>`)}</ul>
    </div>
    <footer style="border-top:1px solid #cfd8d7;padding:12px 18px;display:flex;align-items:center;gap:12px 14px;flex-wrap:wrap;background:#fff">
      <div style="flex:1 1 100%;display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap"><span style="font-weight:600">Send to</span>
        <div role="group" aria-label="Send to" style="display:flex;gap:2px;padding:2px;border-radius:9px;background:#dfe7e6">${v.dests.map((d) => html`<button onClick=${d.go} aria-pressed=${d.on} style="height:30px;padding:0 14px;border:0;border-radius:7px;font-weight:600;background:${d.bg};color:${d.fg}">${d.t}</button>`)}</div>
        <span class=${v.destCls} style="flex:1 1 200px">${v.destText}</span>${v.destAct ? html`<button class="b" onClick=${v.destGo}>${v.destAct}</button>` : null}</div>
      <div style="flex:1 1 220px"><strong style="font-size:20px;font-weight:650">${v.total}</strong><p class="m">${v.math}</p></div>
      ${v.blocked ? html`<span class="msg err">${v.blocked}</span>` : null}
      <button class="b p" style="height:40px;padding:0 20px;font-size:15px" onClick=${v.review} disabled=${v.cantSend}>Review and send</button>
    </footer>
  </section>

  <section class="pane code" aria-label="Selected job" style="padding:18px">
    ${v.cur ? html`<div style="display:flex;flex-direction:column;gap:12px">
      <div><h2 class="h">${v.cur.title}</h2><p class="m">${v.cur.sub}</p><p class="m" id="eta" style="margin-top:4px">${v.etaText}</p></div>
      ${v.cur.msgs.map((w) => html`<div class=${w.cls}><span>${w.t}</span>${w.act ? html`<div style="margin-top:6px"><button class="b" onClick=${w.go}>${w.act}</button></div>` : null}</div>`)}
      ${v.cur.inps.map((i) => html`<div><p style="font-size:13px;font-weight:600;margin-bottom:6px;overflow-wrap:anywhere">${i.file}</p><pre>${i.text}</pre></div>`)}
    </div>` : null}
    ${v.noCur ? html`<p class="m">Pick a job to see the ORCA input it will send.</p>` : null}
  </section>
</div>
` : null}

${v.isPresets ? html`
<div class="panes">
  <section class="pane side" aria-label="Preset list" style="padding:14px"><ul style="display:flex;flex-direction:column;gap:2px">
    ${v.plist.map((p) => html`<li><button onClick=${p.go} aria-pressed=${p.on} style="width:100%;text-align:left;border:0;border-radius:8px;padding:9px 12px;background:${p.bg};color:${p.fg}"><strong style="display:block;font-weight:600">${p.name}</strong><span style="font-size:13px">${p.sub}</span></button></li>`)}</ul>
    <button class="b" style="margin-top:12px;width:100%" onClick=${v.newPreset}>New preset</button>
  </section>
  <section class="pane mid" aria-label="Edit preset" style="flex:1;padding:24px">
    <div style="max-width:680px;display:flex;flex-direction:column;gap:20px">
      <label><span class="k" style="display:block">Name</span><input id="pname" class="t" style="font-size:18px;font-weight:600;height:42px" value=${v.ed.name} onInput=${v.ed.setName} /></label>
      <div class="two"><label><span class="k" style="display:block">Starting method</span><select id="pmeth" value=${v.ed.meth} onChange=${v.ed.setMeth}>${v.methOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select></label>
      <label><span class="k" style="display:block">Starting basis set</span><select id="pbasis" value=${v.ed.basis} onChange=${v.ed.setBasis}>${v.basisOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select></label></div>
      <p class="m">Solvent, charge and multiplicity aren't part of a preset. You pick them for each batch.</p>
      <div><h2 class="h" style="margin-bottom:10px">Steps</h2><ol style="border:1px solid #cfd8d7;border-radius:10px">
        ${v.ed.steps.map((s) => html`<li style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px;border-top:${s.line}"><strong style="width:20px">${s.n}</strong>
          <select aria-label=${s.tl} style="flex:2 1 170px;width:auto" value=${s.k} onChange=${s.setK}>${v.taskOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select>
          <select aria-label=${s.ml} style="flex:2 1 150px;width:auto" value=${s.m} onChange=${s.setM}>${v.stepMeths.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select>
          ${s.own ? html`<select aria-label=${s.bl} style="flex:1 1 120px;width:auto" value=${s.b} onChange=${s.setB}>${v.basisOpts.map((o) => html`<option value=${o.v}>${o.t}</option>`)}</select>` : null}
          <button class="b" onClick=${s.up} disabled=${s.first} aria-label=${s.upl}>Up</button><button class="b" onClick=${s.rm} disabled=${s.only} aria-label=${s.rml}>Remove</button></li>`)}
      </ol><button class="l" style="margin-top:8px" onClick=${v.ed.add}>Add a step</button>
      <p class="m">Each step starts from the final shape of the one before it.</p></div>
      <div class="r"><button class="b p" onClick=${v.ed.use}>Use this preset</button><button class="b" onClick=${v.ed.dup}>Duplicate</button><button class="b" onClick=${v.ed.del} disabled=${v.ed.one}>Delete</button><span class="m">Changes save as you make them.</span></div>
    </div>
  </section>
</div>
` : null}

${v.isSent ? html`
<div class="panes">
  <section class="pane mid" aria-label="Sent jobs" style="flex:1">
    ${v.noneSent ? html`<p class="m" style="padding:40px 18px;text-align:center">Nothing sent yet. Jobs you send show up here, with their results.</p>` : null}
    <ul>${v.sent.map((j) => html`<li key=${j.id} style="border-bottom:1px solid #dde3e2"><button onClick=${j.go} aria-pressed=${j.on} style="width:100%;border:0;text-align:left;padding:13px 18px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;background:${j.bg}"><span style="flex:1 1 240px;min-width:0"><strong style="font-size:15px;font-weight:650">${j.mol}</strong><span class="m" style="display:block">${j.what}</span></span><span class="m">${j.when}</span><span class=${j.cls} style="border-radius:6px;padding:4px 10px;font-size:13px;font-weight:600">${j.status}</span></button></li>`)}</ul>
  </section>
  <section class="pane code" aria-label="Job details" style="padding:20px">${v.sd ? html`<div style="display:flex;flex-direction:column;gap:14px">
    <div><h2 style="font-size:20px;font-weight:650;overflow-wrap:anywhere">${v.sd.mol}</h2><p class="m">${v.sd.what}</p>${v.sd.note ? html`<p style="margin-top:6px">${v.sd.note}</p>` : null}</div>
    <div class=${v.sd.cls}><strong style="font-weight:600">${v.sd.status}</strong>${v.sd.now ? html`<span style="display:block">${v.sd.now}</span>` : null}${v.sd.why ? html`<span style="display:block">${v.sd.why}</span>` : null}</div>
    ${v.sd.trouble ? html`<p class="msg warn">${v.sd.trouble} The app keeps trying.</p>` : null}
    ${v.sd.look ? html`<p class="msg warn">${v.sd.look}</p>` : null}
    ${v.sd.hasRows ? html`<table style="width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums"><tbody>${v.sd.rows.map((r) => html`<tr style="border-top:1px solid #dde3e2"><th scope="row" style="text-align:left;font-weight:400;color:#4d5a58;padding:7px 8px 7px 0">${r.k}</th><td style="text-align:right">${r.v}</td></tr>`)}</tbody></table>` : null}
    ${v.sd.shape ? html`<button class="b p" style="height:40px" onClick=${v.sd.open}>${v.sd.openText}</button>${v.sd.change ? html`<button class="l" style="margin-top:-8px" onClick=${v.sd.change}>Use a different app</button>` : null}` : null}
    <div class="r">${v.sd.over ? html`<button class="b" onClick=${v.sd.folder}>Show files</button>` : null}${v.sd.again ? html`<button class="b" onClick=${v.sd.redo}>Send again</button>` : null}${v.sd.over ? html`<button class="b" onClick=${v.sd.remove}>Remove from list</button>` : null}${v.sd.running ? html`<button class="b" onClick=${v.sd.showTail}>Show end of output</button>` : null}${v.sd.canCancel && !v.sd.sure ? html`<button class="b" onClick=${v.sd.askCancel}>Cancel job</button>` : null}</div>
    ${v.sd.canCancel && v.sd.sure ? html`<div class="msg warn"><p>Stop this job? Its progress is lost.</p><div class="r" style="margin-top:8px"><button class="b" onClick=${v.sd.cancel}>Stop it</button><button class="b" onClick=${v.sd.keep}>Keep it running</button></div></div>` : null}
    ${v.sd.tail ? html`<pre ref=${(el) => { if (el) el.scrollTop = el.scrollHeight; }} style="max-height:320px;overflow:auto;white-space:pre;overflow-wrap:normal">${v.sd.tail}</pre>` : null}
    ${v.sd.over ? html`<p class="m" style="overflow-wrap:anywhere">Files are in ${v.sd.where}. Removing a job from the list keeps them.</p>` : null}
  </div>` : null}</section>
</div>
` : null}

${v.dev ? html`
<div class="pane" style="flex:1;padding:24px 18px 90px"><div style="max-width:1180px;margin:0 auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:20px;align-items:start">
  <section aria-label="PC" style="border:1px solid #cfd8d7;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:16px">
    <div><h2 style="font-size:20px;font-weight:650">${v.dev.t}</h2><p class="m">${v.dev.sub}</p></div>
    <div class="r"><button class="b p" style="height:36px" onClick=${v.dev.test} disabled=${v.dev.off}>${v.dev.btn}</button><button class="b" style="height:36px" onClick=${v.dev.doWake} disabled=${v.dev.wakeOff}>Wake the PC</button>${v.dev.missing ? html`<span class="m">${v.dev.missing}</span>` : null}</div>
    ${v.pcOld ? html`<div class="msg warn r" id="pcold"><span style="flex:1 1 240px">${v.pcOld.text}</span>${v.pcOld.files ? html`<button class="b" onClick=${v.pcOld.files}>Show setup files</button>` : null}${v.pcOld.btn ? html`<button class="b" onClick=${v.pcOld.go} disabled=${v.pcOld.run}>${v.pcOld.run ? 'Working…' : v.pcOld.btn}</button>` : null}</div>` : null}
    ${v.dev.tested ? html`<div aria-live="polite" style="display:flex;flex-direction:column;gap:12px">
      <ol style="border:1px solid #dde3e2;border-radius:9px">${v.dev.steps.map((s) => html`<li style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #eef2f1"><span style="overflow-wrap:anywhere">${s.t}</span><span class=${s.cls} style="border-radius:6px;padding:2px 8px;font-size:13px;white-space:nowrap">${s.st}</span></li>`)}</ol>
      ${v.dev.ask ? html`<div class="msg warn" style="display:flex;flex-direction:column;gap:8px"><strong style="font-weight:600">${v.dev.askT}</strong><code style="overflow-wrap:anywhere">${v.dev.print}</code><span>To check, run this in the PC’s Ubuntu window and compare:</span><code style="overflow-wrap:anywhere">${v.dev.cmd}</code><div class="r"><button class="b" onClick=${v.dev.yes}>It matches</button><button class="b" onClick=${v.dev.no}>It doesn’t match</button></div></div>` : null}
      ${v.dev.why ? html`<p class="msg err">${v.dev.why}</p>` : null}
      ${v.dev.done ? html`<p class="msg info">${v.dev.done}</p>` : null}</div>` : null}
    <div class="two" style="gap:14px 12px">${v.dev.fields.map((f) => html`<label key=${f.id} for=${f.id}><span class="k" style="display:block">${f.label}</span><input id=${f.id} class="t" autocomplete="off" spellcheck="false" aria-describedby=${f.hid} style="border-color:${f.line}" value=${f.value} onInput=${f.set} /><span id=${f.hid} style="display:block;font-size:13px;margin-top:4px"><span style="color:#8c1f10">${f.err}</span><span style="color:#4d5a58">${f.hint}</span></span></label>`)}</div>
  </section>
  <div style="display:flex;flex-direction:column;gap:20px">
  <section aria-label="This Mac's key" style="border:1px solid #cfd8d7;border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:12px">
    <h2 style="font-size:20px;font-weight:650">This Mac’s key</h2>
    ${v.dev.noKey ? html`<p>The PC knows this Mac by a key. There isn’t one at that place yet.</p><div class="r"><button class="b p" style="height:36px" onClick=${v.dev.makeKey}>Create the key</button></div>` : null}
    ${v.dev.line ? html`<p>Give this line to the PC’s setup script. It’s the public half, so it’s safe to copy.</p><pre>${v.dev.line}</pre><div class="r"><button class="b" onClick=${v.dev.copyKey}>Copy</button></div>` : null}
    ${v.dev.noLine ? html`<p class="msg warn">This key has a password, so the app can’t use it on its own. Pick another file name to create a new key.</p>` : null}
  </section>
  <section aria-label="Server" style="border:1px solid #cfd8d7;border-radius:12px;padding:20px"><h2 style="font-size:20px;font-weight:650">Server</h2><p class="m" style="margin-top:4px">Comes in the next version, once the server’s queue is running.</p></section>
  <section aria-label="About" style="border:1px solid #cfd8d7;border-radius:12px;padding:20px"><h2 style="font-size:20px;font-weight:650">About this app</h2><p style="margin-top:4px">${v.notice}</p></section>
  </div>
</div></div>
` : null}

${v.toast ? html`<div role="status" style="position:fixed;left:50%;bottom:84px;transform:translateX(-50%);background:#17201f;color:#fff;border-radius:10px;padding:12px 14px 12px 18px;display:flex;gap:14px;align-items:center;max-width:92%;z-index:5"><span>${v.toast}</span><button onClick=${v.hideToast} style="background:none;border:0;color:#a9dfe2;font-weight:600;padding:4px">Close</button></div>` : null}

${v.first ? html`
<div style="position:fixed;inset:0;background:rgba(10,30,32,.5);display:grid;place-items:center;padding:16px;z-index:6"><div role="dialog" aria-modal="true" aria-labelledby="nt" style="background:#fff;border-radius:14px;width:480px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:14px">
  <h2 id="nt" style="font-size:20px;font-weight:650">This app was written by AI</h2>
  <p>${v.notice}</p><p class="m">You can read this again in Connections, under About this app.</p>
  <div class="r" style="justify-content:flex-end"><button class="b p" style="height:40px;padding:0 22px" onClick=${v.understood}>I understand</button></div>
</div></div>` : null}

${v.pick ? html`
<div style="position:fixed;inset:0;background:rgba(10,30,32,.5);display:grid;place-items:center;padding:16px;z-index:4"><div role="dialog" aria-modal="true" aria-labelledby="pk" style="background:#fff;border-radius:14px;width:460px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:14px">
  <h2 id="pk" style="font-size:20px;font-weight:650">Which app should open results?</h2>
  <p>The app remembers your choice. It opens ORCA’s .out file, and you can change the app later, under the same button.</p>
  <div class="r" style="justify-content:flex-end"><button class="b" style="height:40px" onClick=${v.pick.close}>Cancel</button><button class=${v.pick.avo ? 'b' : 'b p'} style="height:40px" onClick=${v.pick.other}>Choose an app…</button>${v.pick.avo ? html`<button class="b p" style="height:40px" onClick=${v.pick.useAvo}>Use ${v.pick.avo}</button>` : null}</div>
</div></div>` : null}

${v.reviewing ? html`
<div style="position:fixed;inset:0;background:rgba(10,30,32,.5);display:grid;place-items:center;padding:16px;z-index:4"><div role="dialog" aria-modal="true" aria-labelledby="rv" style="background:#fff;border-radius:14px;width:560px;max-width:100%;max-height:90vh;overflow:auto;padding:24px;display:flex;flex-direction:column;gap:14px">
  <h2 id="rv" style="font-size:22px;font-weight:650">Send ${v.total}?</h2>
  <p>${v.rv.line}</p>
  ${v.eta ? html`<p>Time: ${v.eta}</p>` : null}
  ${v.busy ? html`<p class=${v.busy.warn ? 'msg warn' : 'm'}>${v.busy.run ? 'Checking how busy the PC is…' : v.busy.text}</p>` : null}
  ${v.rv.msgs.map((w) => html`<p class=${w.cls}>${w.t}</p>`)}
  <ul style="border:1px solid #d6dddc;border-radius:9px;max-height:260px;overflow:auto">${v.rv.jobs.map((j) => html`<li style="padding:8px 12px;border-bottom:1px solid #e8edec"><strong style="font-weight:600">${j.mol}</strong> <span class="m">${j.qm}</span><span class="m" style="display:block">${j.what}</span></li>`)}</ul>
  <div class="r" style="justify-content:flex-end"><button class="b" style="height:40px" onClick=${v.closeReview}>Go back</button><button class="b p" style="height:40px;padding:0 22px" onClick=${v.send} disabled=${v.sending}>${v.sending ? 'Sending…' : 'Send'}</button></div>
</div></div>` : null}
</div>`;
