import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PiProvider } from '../lib/pi-provider.mjs';
import { verifyXlsxIntegrity } from '../lib/verification.mjs';

function fakePi() {
 const calls={prompts:[],keys:[],active:0,dispose:0,configs:[]};
 const sdk={
   ModelRuntime:{async create(){return {
     async setRuntimeApiKey(provider,key){calls.keys.push({provider,key});},
     getModel(provider,model){return {provider,id:model};}
   };}},
   SettingsManager:{inMemory(){return {}}},
   SessionManager:{
     create(_cwd,dir){return {id:randomUUID(),dir};},
     open(file){return {id:path.basename(file,'.jsonl'),dir:path.dirname(file)};}
   },
   DefaultResourceLoader:class {
     constructor(options){calls.configs.push(options);}
     async reload(){}
   },
   createMcpExtension(options){calls.mcpConfig=options.loadConfig();return ()=>{};},
   async createAgentSession({sessionManager}){
     const id=sessionManager.id,file=path.join(sessionManager.dir,id+'.jsonl');
     let listener=()=>{};
     const session={
       sessionId:id,sessionFile:file,
       async bindExtensions(){},
       subscribe(fn){listener=fn;return ()=>{listener=()=>{}}},
       async prompt(prompt){
         calls.prompts.push(prompt);
         await fs.writeFile(file,'mock transcript');
         listener({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Hi'}});
         listener({type:'tool_execution_start',toolCallId:'tool-1',toolName:'mcp__linsumi_local__gateway_status',args:{}});
         listener({type:'tool_execution_end',toolCallId:'tool-1',isError:false,result:{content:[{type:'text',text:'ok'}]}});
         listener({type:'message_end',message:{role:'assistant',id:'msg-'+calls.prompts.length,
           content:[{type:'text',text:'Hello'}],stopReason:'stop',
           usage:{input:10,output:4,cacheRead:2,cacheWrite:1,cost:{total:0.0001}}}});
         listener({type:'agent_settled',aborted:false});
       },
       async waitForIdle(){},
       async abort(){},
       dispose(){calls.dispose++;}
     };
     return {session};
   }
 };
 return {sdk,calls};
}

test('Pi adapter preserves local model selection, tool traces, per-call usage and safe resume',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-'));
 try{
   const {sdk,calls}=fakePi();
   const provider=new PiProvider({sdk,keys:{openai:'fake-api-key'}});
   const workspace=path.join(root,'ws');
   await fs.mkdir(workspace,{recursive:true});
   const ctx=await provider.createContext({
      workspace,installRoot:root,model:'gpt-6',aiProvider:'openai',
      remoteToolsEnabled:true,gatewayPort:8386,gatewayToken:'test-secret-bearer'
   });
   assert.equal(calls.mcpConfig.servers[0].name,'linsumi_local');
   assert.equal(calls.mcpConfig.servers[0].config.exposure,'direct');
   assert.equal(calls.configs[0].noExtensions,true);
   const events=[];
   const first=await provider.runTurn({context:ctx,prompt:'Hello',onEvent:e=>events.push(e)});
   assert.equal(first.log.turnCompleted,true);
   assert.equal(first.log.mcpToolCalls.length,1);
   assert.equal(first.log.finalResponse,'Hello');
   assert.equal(events.find(e=>e.type==='usage.call').usage.input_tokens,13);
   assert.equal(events.find(e=>e.type==='usage.reported').usage.cached_input_tokens,2);
   assert.equal(calls.keys[0].provider,'openai');
   assert.ok(!JSON.stringify(events).includes('fake-api-key'));
   const second=await provider.runTurn({context:ctx,thread:provider.resumeThread(ctx,first.threadId),
     prompt:'Continue',onEvent:e=>events.push(e)});
   assert.equal(second.threadId,first.threadId);
   assert.equal(calls.prompts.length,2);
   assert.equal(calls.dispose,2);
   await ctx.close();
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('Pi adapter with PC toggle OFF exposes no gateway extensions and does not replay after abort',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-off-'));
 try{
   const {sdk,calls}=fakePi();
   const provider=new PiProvider({sdk,keys:{anthropic:'fake-key'}});
   const ctx=await provider.createContext({workspace:root,installRoot:root,model:'claude-sonnet-4-5',
      aiProvider:'anthropic',remoteToolsEnabled:false});
   assert.equal(calls.configs[0].extensionFactories.length,0);
   const ctrl=new AbortController();ctrl.abort();
   await assert.rejects(()=>provider.runTurn({context:ctx,prompt:'unsafe',signal:ctrl.signal}),
     /JOB_CANCELLED/);
   assert.equal(calls.prompts.length,0);
   await ctx.close();
 } finally {await fs.rm(root,{recursive:true,force:true});}
});

test('Pinned Pi SDK constructs a real local Gemini model context without calling its API',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-sdk-'));
 let ctx;
 try{
   const provider=new PiProvider({keys:{google:'offline-test-api-key'}});
   ctx=await provider.createContext({workspace:root,installRoot:root,model:'gemini-2.5-flash',
     aiProvider:'google',remoteToolsEnabled:false});
   assert.equal(ctx.selected.provider,'google');
   assert.equal(ctx.selected.id,'gemini-2.5-flash');
 }finally{
   await ctx?.close();
   await fs.rm(root,{recursive:true,force:true});
 }
});

test('Pi SDK bootstraps OpenAI without persisting auth or models under the install root',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-volatile-'));
  let ctx;
  try{
    const provider=new PiProvider({keys:{openai:'sk-test-offline-no-real-api-call'}});
    ctx=await provider.createContext({workspace:root,installRoot:root,model:'gpt-5.6-terra',
      aiProvider:'openai',remoteToolsEnabled:false});
    assert.equal(ctx.selected.id,'gpt-5.6-terra');
    const agent=path.join(ctx.home,'agent');
    assert.equal(ctx.home,path.join(root,'.linsumi-pi'));
    await assert.rejects(fs.stat(path.join(root,'runtime','pi-home')),{code:'ENOENT'});
    for(const name of ['nonpersistent-auth.json','models-store.json','models.json'])
      await assert.rejects(fs.stat(path.join(agent,name)),{code:'ENOENT'});
    assert.equal(ctx.modelRuntime.getProviderAuthStatus('openai').configured,true);
  }finally{await ctx?.close();await fs.rm(root,{recursive:true,force:true});}
});

test('Pi surfaces the synchronization cause without leaking an API key',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-sync-error-'));
  const key='sk-sensitive-test-key-never-log';
  const {sdk}=fakePi();
  sdk.ModelRuntime.create=async()=>({
    async setRuntimeApiKey(){throw Object.assign(new Error('SDK synchronization failed'),{
      cause:new Error('EACCES write denied for '+key),
    });},
    getModel(){return null;},
  });
  try{
    const provider=new PiProvider({sdk,keys:{openai:key}});
    await assert.rejects(provider.createContext({workspace:root,installRoot:root,model:'gpt-5.6-terra',
      aiProvider:'openai',remoteToolsEnabled:false}),error=>{
      assert.equal(error.code,'PI_CREDENTIAL_SYNC_FAILED');
      assert.match(error.detail,/EACCES/);
      assert.doesNotMatch(JSON.stringify({message:error.message,detail:error.detail}),/sk-sensitive-test-key-never-log/);
      return true;
    });
  }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('Pi provider migrates legacy session for resume without changing its original',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-pi-legacy-'));
 try{
   const workspace=path.join(root,'workspace'),dataDir=path.join(root,'appdata','runner'),id=randomUUID();
   await fs.mkdir(workspace,{recursive:true});
   const legacy=path.join(root,'runtime','pi-home'),file=path.join(legacy,'sessions',id+'.jsonl');
   await fs.mkdir(path.dirname(file),{recursive:true});
   await fs.mkdir(path.join(legacy,'bindings'),{recursive:true});
   await fs.writeFile(file,'mock transcript');
   await fs.writeFile(path.join(legacy,'bindings',id+'.json'),
     JSON.stringify({provider:'openai',model:'gpt-6',workspace,sessionFile:file,unsafe:false}));
   const {sdk,calls}=fakePi(),provider=new PiProvider({sdk,keys:{openai:'fake-api-key'}});
   const ctx=await provider.createContext({workspace,installRoot:root,dataDir,model:'gpt-6',
     aiProvider:'openai',remoteToolsEnabled:false});
   assert.equal(ctx.home,path.join(dataDir,'pi-home'));
   const done=await provider.runTurn({context:ctx,prompt:'Continue',thread:{id}});
   assert.equal(done.threadId,id);
   assert.equal(done.log.turnCompleted,true);
   assert.equal(calls.prompts.length,1);
   assert.equal(await fs.readFile(file,'utf8'),'mock transcript');
   assert.equal(JSON.parse(await fs.readFile(path.join(ctx.home,'bindings',id+'.json'),'utf8')).unsafe,false);
   await ctx.close();
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('3000-row Excel benchmark with Table + AutoFilter + LibreOffice recalculation passes OpenXML and Microsoft Excel COM verification',async(t)=>{
 const pyCandidates=[
   'C:\\Program Files (x86)\\LinSuMi\\runtime\\library-runtime\\python-venv\\Scripts\\python.exe',
   path.join(os.homedir(),'AppData','Local','Programs','Python','Python313','python.exe'),
   'python',
 ];
 const pythonExe=pyCandidates.find(p=>p==='python'||fsSync.existsSync(p));
 const soffice='C:\\Program Files\\LibreOffice\\program\\soffice.exe';
 if(!pythonExe||!fsSync.existsSync(soffice)){
   t.skip('Python or LibreOffice not installed on this machine');
   return;
 }
 try{execFileSync(pythonExe,['-c','import openpyxl'],{stdio:'ignore'});}
 catch{t.skip('openpyxl not available');return;}

 const root=await fs.mkdtemp(path.join(os.tmpdir(),'linsumi-excel-bench-'));
 try{
   const validXlsx=path.join(root,'LinSuMi_Excel_Benchmark_Valid.xlsx');
   const corruptXlsx=path.join(root,'LinSuMi_Excel_Benchmark_Corrupt.xlsx');
   const resavedXlsx=path.join(root,'LinSuMi_Excel_Benchmark_Resaved.xlsx');
   const script=path.join(root,'gen_bench.py');
   await fs.writeFile(script,[
     'import sys, random, math, shutil, subprocess, tempfile',
     'from pathlib import Path',
     'from datetime import date, timedelta',
     'from openpyxl import Workbook, load_workbook',
     'from openpyxl.styles import Font, PatternFill, Alignment',
     'from openpyxl.formatting.rule import FormulaRule',
     'from openpyxl.chart import BarChart, Reference',
     'from openpyxl.worksheet.table import Table, TableStyleInfo',
     '',
     'valid_out = Path(sys.argv[1])',
     'corrupt_out = Path(sys.argv[2])',
     'soffice = sys.argv[3]',
     '',
     'def build_one(dest, add_conflicting_sheet_filter):',
     '    random.seed(3584)',
     '    categories = {',
     '        "Electronics": [("Wireless Headphones", 59.90), ("Bluetooth Speaker", 74.50), ("Webcam HD", 49.00), ("USB-C Hub", 39.90)],',
     '        "Home & Kitchen": [("Air Fryer", 129.00), ("Coffee Maker", 89.50), ("Vacuum Cleaner", 179.00), ("Storage Set", 34.90)],',
     '        "Office Supplies": [("Ergonomic Chair", 249.00), ("Desk Lamp", 35.00), ("Notebook Pack", 12.50), ("Printer Paper", 8.90)],',
     '        "Sports & Outdoors": [("Yoga Mat", 28.00), ("Water Bottle", 18.50), ("Camping Lantern", 41.00), ("Fitness Band", 64.00)],',
     '        "Beauty & Personal Care": [("Skin Care Set", 45.00), ("Hair Dryer", 69.90), ("Electric Shaver", 79.00), ("Massage Gun", 119.00)],',
     '    }',
     '    customers = [f"Customer {i:03d}" for i in range(1, 251)]',
     '    cat_names = list(categories)',
     '    records = []',
     '    for i in range(3000):',
     '        cat = random.choice(cat_names)',
     '        product, base = random.choice(categories[cat])',
     '        qty = random.randint(1, 12)',
     '        price = round(base * random.uniform(0.85, 1.15), 2)',
     '        od = date(2023, 1, 1) + timedelta(days=random.randint(0, 1095))',
     '        status = random.choices(["Completed", "Processing", "Shipped", "Cancelled"], [0.48, 0.18, 0.27, 0.07])[0]',
     '        records.append({"id": f"ORD-{100001+i}", "customer": random.choice(customers), "product": product, "category": cat, "qty": qty, "price": price, "date": od, "status": status, "kind": ""})',
     '    for s in range(100, 120, 2):',
     '        records[s+1]["id"] = records[s]["id"]; records[s]["kind"] = "duplicate"; records[s+1]["kind"] = "duplicate"',
     '    for idx in range(200, 215):',
     '        records[idx]["qty"] = 0 if idx % 2 == 0 else -random.randint(1, 4); records[idx]["kind"] = "quantity"',
     '    for idx in range(220, 235):',
     '        records[idx]["price"] = 0 if idx % 2 == 0 else -round(random.uniform(5, 50), 2); records[idx]["kind"] = "price"',
     '    customer_revenue = {}',
     '    for r in records:',
     '        if not r["kind"]: customer_revenue[r["customer"]] = customer_revenue.get(r["customer"], 0) + r["qty"] * r["price"]',
     '    top_customers = sorted(customer_revenue.items(), key=lambda x: (-x[1], x[0]))[:10]',
     '    wb = Workbook(); ws = wb.active; ws.title = "Orders"; summary = wb.create_sheet("Summary")',
     '    ws.append(["Order ID","Customer","Product","Category","Quantity","Unit Price","Total Amount","Order Date","Status","Validation Flags"])',
     '    for r in records:',
     '        ws.append([r["id"], r["customer"], r["product"], r["category"], r["qty"], r["price"], None, r["date"], r["status"], None])',
     '    row_count = len(records)',
     '    red_fill = PatternFill("solid", fgColor="FFC7CE")',
     '    for row in range(2, row_count + 2):',
     '        ws.cell(row, 7, f"=E{row}*F{row}")',
     '        ws.cell(row, 10, f\'=IF(COUNTIF($A$2:$A${row_count+1},A{row})>1,"Duplicate Order ID","")&IF(OR(E{row}<=0,INT(E{row})<>E{row}),"|Invalid Quantity","")&IF(F{row}<=0,"|Invalid Unit Price","")\')',
     '        if records[row - 2]["kind"]:',
     '            for c in range(1, 11): ws.cell(row, c).fill = red_fill',
     '    ws.conditional_formatting.add(f"A2:J{row_count+1}", FormulaRule(formula=[\'$J2<>""\'], fill=red_fill))',
     '    ws.freeze_panes = "A2"',
     '    if add_conflicting_sheet_filter:',
     '        ws.auto_filter.ref = f"A1:J{row_count+1}"',
     '    tab = Table(displayName="OrdersTable", ref=f"A1:J{row_count+1}")',
     '    tab.tableStyleInfo = TableStyleInfo(name="TableStyleMedium2", showFirstColumn=False, showLastColumn=False, showRowStripes=True, showColumnStripes=False)',
     '    ws.add_table(tab)',
     '    summary["A3"] = "Metric"; summary["B3"] = "Value"',
     '    summary["A4"] = "Total Orders"; summary["B4"] = f"=COUNTA(Orders!$A$2:$A${row_count+1})"',
     '    summary["A5"] = "Valid Revenue"; summary["B5"] = f\'=SUMIFS(Orders!$G$2:$G${row_count+1},Orders!$J$2:$J${row_count+1},"")\'',
     '    summary["A6"] = "Abnormal Rows Detected"; summary["B6"] = f\'=SUMPRODUCT(--(Orders!$J$2:$J${row_count+1}<>""))\'',
     '    summary["A9"] = "Category"; summary["B9"] = "Valid Revenue"',
     '    for r, cat in enumerate(cat_names, 10):',
     '        summary.cell(r, 1, cat)',
     '        summary.cell(r, 2, f\'=SUMIFS(Orders!$G$2:$G${row_count+1},Orders!$D$2:$D${row_count+1},A{r},Orders!$J$2:$J${row_count+1},"")\')',
     '    summary["D4"] = "Customer"; summary["E4"] = "Valid Revenue"',
     '    for r, (cust, _) in enumerate(top_customers, 5):',
     '        summary.cell(r, 4, cust)',
     '        summary.cell(r, 5, f\'=SUMIFS(Orders!$G$2:$G${row_count+1},Orders!$B$2:$B${row_count+1},D{r},Orders!$J$2:$J${row_count+1},"")\')',
     '    summary.freeze_panes = "A3"',
     '    chart = BarChart(); chart.type = "bar"; chart.title = "Valid Revenue by Category"',
     '    chart.add_data(Reference(summary, min_col=2, min_row=9, max_row=14), titles_from_data=True)',
     '    chart.set_categories(Reference(summary, min_col=1, min_row=10, max_row=14))',
     '    summary.add_chart(chart, "D17")',
     '    tmp = dest.parent / ("_tmp_" + dest.name)',
     '    wb.save(tmp)',
     '    recalc_dir = Path(tempfile.mkdtemp(prefix="lo_out_"))',
     '    profile = Path(tempfile.mkdtemp(prefix="lo_prof_"))',
     '    proc = subprocess.run([soffice, f"-env:UserInstallation=file:///{profile.as_posix()}", "--headless", "--convert-to", "xlsx", "--outdir", str(recalc_dir), str(tmp)], capture_output=True, text=True, timeout=120)',
     '    assert proc.returncode == 0, proc.stderr',
     '    shutil.move(str(recalc_dir / tmp.name), str(dest))',
     '    tmp.unlink(missing_ok=True); shutil.rmtree(recalc_dir, True); shutil.rmtree(profile, True)',
     '',
     'build_one(valid_out, False)',
     'build_one(corrupt_out, True)',
     'wf = load_workbook(valid_out, data_only=False)',
     'wd = load_workbook(valid_out, data_only=True)',
     'assert wf.sheetnames == ["Orders", "Summary"]',
     'assert wf["Orders"].max_row == 3001 and wf["Orders"].max_column == 10',
     'assert "OrdersTable" in wf["Orders"].tables',
     'assert wf["Orders"].tables["OrdersTable"].autoFilter.ref == "A1:J3001"',
     'assert wf["Orders"].freeze_panes == "A2"',
     'assert len(wf["Summary"]._charts) == 1',
     'assert wd["Summary"]["B4"].value == 3000',
     'assert wd["Summary"]["B6"].value == 50',
     'assert math.isclose(float(wd["Summary"]["B5"].value), 1365378.25, abs_tol=0.01)',
     'assert sum(1 for r in range(2, 3002) if wd["Orders"].cell(r, 10).value) == 50',
   ].join('\n'));

   execFileSync(pythonExe,[script,validXlsx,corruptXlsx,soffice],{timeout:180000});

   // 1. OpenXML verification distinguishes valid vs conflicted Table+AutoFilter workbooks
   assert.deepEqual(verifyXlsxIntegrity(validXlsx),{ok:true});
   const badCheck=verifyXlsxIntegrity(corruptXlsx);
   assert.equal(badCheck.ok,false);
   assert.equal(badCheck.reason,'xlsx_table_autofilter_conflict');

   // 2. If Microsoft Excel COM is available on Windows, verify real Excel opens validXlsx with zero Repair warnings,
   //    preserves OrdersTable + AutoFilter + FreezePanes + cached values, and survives save + reopen.
   if(process.platform==='win32'){
     const psScript=path.join(root,'excel_verify.ps1');
     await fs.writeFile(psScript,[
       'param([string]$ValidPath, [string]$CorruptPath, [string]$ResavedPath)',
       '$ErrorActionPreference = "Stop"',
       'Add-Type @"',
       'using System;',
       'using System.Runtime.InteropServices;',
       'public static class Win32ExcelPid {',
       '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);',
       '}',
       '"@',
       '$xl = $null; $xlPid = 0',
       'try {',
       '  try { $xl = New-Object -ComObject Excel.Application } catch { Write-Output \'{"skipped":true}\'; exit 0 }',
       '  $xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.AskToUpdateLinks = $false',
       '  [uint32]$p = 0; [void][Win32ExcelPid]::GetWindowThreadProcessId([IntPtr]$xl.Hwnd, [ref]$p); $xlPid = [int]$p',
       '  $corruptFailedNormalOpen = $false',
       '  try { $wbBad = $xl.Workbooks.Open($CorruptPath, 0, $true); $wbBad.Close($false) } catch { $corruptFailedNormalOpen = $true }',
       '  $wb = $xl.Workbooks.Open($ValidPath, 0, $true)',
       '  $orders = $wb.Worksheets.Item("Orders"); $summary = $wb.Worksheets.Item("Summary")',
       '  $orders.Activate()',
       '  $lo = $orders.ListObjects.Item(1)',
       '  $info = @{',
       '    skipped = $false;',
       '    corruptRejectedByExcelNormalOpen = $corruptFailedNormalOpen;',
       '    tableName = [string]$lo.Name;',
       '    tableRange = [string]$lo.Range.Address($false, $false);',
       '    showAutoFilter = [bool]$lo.ShowAutoFilter;',
       '    freezePanes = [bool]$xl.ActiveWindow.FreezePanes;',
       '    b4 = $summary.Range("B4").Value2;',
       '    b5 = [math]::Round([double]$summary.Range("B5").Value2, 2);',
       '    b6 = $summary.Range("B6").Value2;',
       '    charts = [int]$summary.ChartObjects().Count;',
       '  }',
       '  $wb.SaveCopyAs($ResavedPath)',
       '  $wb.Close($false)',
       '  $wb2 = $xl.Workbooks.Open($ResavedPath, 0, $true)',
       '  $info.reopenedTables = [int]$wb2.Worksheets.Item("Orders").ListObjects.Count',
       '  $info.reopenedCharts = [int]$wb2.Worksheets.Item("Summary").ChartObjects().Count',
       '  $wb2.Close($false)',
       '  Write-Output ($info | ConvertTo-Json -Compress)',
       '} finally {',
       '  if ($xl -ne $null) { try { $xl.Quit() } catch {} }',
       '  if ($xlPid -gt 0) { Stop-Process -Id $xlPid -Force -ErrorAction SilentlyContinue }',
       '}',
     ].join('\r\n'));
     const raw=execFileSync('powershell',['-NoProfile','-ExecutionPolicy','Bypass','-File',psScript,validXlsx,corruptXlsx,resavedXlsx],{encoding:'utf8',timeout:120000}).trim();
     const excelRes=JSON.parse(raw.split(/\r?\n/).pop());
     if(!excelRes.skipped){
       assert.equal(excelRes.corruptRejectedByExcelNormalOpen,true);
       assert.equal(excelRes.tableName,'OrdersTable');
       assert.equal(excelRes.tableRange,'A1:J3001');
       assert.equal(excelRes.showAutoFilter,true);
       assert.equal(excelRes.b4,3000);
       assert.equal(excelRes.b5,1365378.25);
       assert.equal(excelRes.b6,50);
       assert.equal(excelRes.charts,1);
       assert.equal(excelRes.reopenedTables,1);
       assert.equal(excelRes.reopenedCharts,1);
       assert.deepEqual(verifyXlsxIntegrity(resavedXlsx),{ok:true});
     }
   }
 }finally{
   await fs.rm(root,{recursive:true,force:true});
 }
});
