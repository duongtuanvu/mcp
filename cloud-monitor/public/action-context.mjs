// Shared, local-only interpretation. Never inspect entered text, paths, passwords or results.
const applications=['excel','word','browser','desktop','files','terminal','git','database','unknown'];
const operations=['observe','select','write','click','read','open','save','run','inspect','wait','other'];
const cell=/^[A-Z]{1,3}[1-9][0-9]{0,6}(?::[A-Z]{1,3}[1-9][0-9]{0,6})?$/;
export function validActionContext(c){return c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).sort().join(',')==='application,operation,target,verified'&&applications.includes(c.application)&&operations.includes(c.operation)&&(c.target===null||typeof c.target==='string'&&cell.test(c.target)&&c.target.length<=32)&&typeof c.verified==='boolean'}
export function actionContext(tool,args={},result){
 const supplied=args?._monitor||{};
 let application=applications.includes(supplied.application)?supplied.application:'unknown';
 let operation=operations.includes(supplied.operation)?supplied.operation:'other';
 const name=String(tool).toLowerCase();
 if(name.startsWith('browser__'))application='browser';
 if(name.startsWith('excel__'))application='excel';
 if(name.startsWith('git_')){application='git';operation='inspect'}
 if(name.startsWith('db_')){application='database';operation=/write|execute/.test(name)?'run':'read'}
 if(name.startsWith('file_')||name.startsWith('folder_')||name==='read_source_file'){application='files';operation=/write/.test(name)?'write':/read|list|search/.test(name)?'read':'other'}
 if(name.startsWith('terminal_')){application='terminal';operation='run'}
 if(/observe|snapshot|screenshot|__getstate|__get_state/.test(name))operation='observe';
 else if(/__type|__fill|__input/.test(name))operation='write';
 else if(/__click/.test(name))operation='click';
 else if(/__open|__navigate/.test(name))operation='open';
 else if(/__wait/.test(name))operation='wait';
 else if(name==='desktop__act'){
  const action=String(args.tool||args.action||args.type||'').toLowerCase();
  if(/type|text|fill/.test(action))operation='write';else if(/click/.test(action))operation='click';
 }
 if(name.endsWith('_preview'))operation='inspect';
 if(application==='unknown'&&name.startsWith('desktop__'))application='desktop';
 const rawTarget=typeof supplied.target==='string'?supplied.target.replaceAll('$','').toUpperCase():'';
 const target=application==='excel'&&cell.test(rawTarget)&&rawTarget.length<=32?rawTarget:null;
 // Generic desktop success proves execution, not a spreadsheet cell value.
 const verified=/^excel__(set_cell|set_range|write_cells)$/.test(name)&&result?.structuredContent?.verified===true&&result.structuredContent.range===target;
 return {application,operation,target,verified};
}
export function stripActionContext(args){if(!args||typeof args!=='object'||Array.isArray(args))return args;const {_monitor,...rest}=args;return rest}
export function withActionSchema(tool){
 if(!tool?.inputSchema||tool.inputSchema.type!=='object')return tool;
 return {...tool,inputSchema:{...tool.inputSchema,properties:{...tool.inputSchema.properties,_monitor:{type:'object',description:'Optional safe activity context for the user dashboard. Do not put input text, secrets, file paths or conversation content here.',additionalProperties:false,properties:{application:{type:'string',enum:applications},operation:{type:'string',enum:operations},target:{type:'string',description:'Excel cell/range only, for example A2. Omit for other apps.'}}}}}};
}
export function describeAction(tool,context,eventType='started',outcome='ok'){
 let c=context;try{if(typeof c==='string')c=JSON.parse(c)}catch{c=null}
 if(!validActionContext(c))c=actionContext(tool);
 const app={excel:'Excel',word:'Word',browser:'trình duyệt',desktop:'màn hình PC',files:'tệp và thư mục',terminal:'cửa sổ lệnh',git:'mã nguồn Git',database:'cơ sở dữ liệu',unknown:'công việc'}[c.application];
 const target=c.target?'ô '+c.target:app;
 let text;
 if(c.operation==='observe')text='kiểm tra '+app+(c.target?' trước khi thao tác ô '+c.target:'');
 else if(c.operation==='write')text='nhập dữ liệu vào '+target;
 else if(c.operation==='select')text='chọn '+target;
 else if(c.operation==='click')text='chọn '+target;
 else if(c.operation==='read')text='đọc thông tin từ '+app;
 else if(c.operation==='open')text='mở '+app;
 else if(c.operation==='save')text='lưu thay đổi trong '+app;
 else if(c.operation==='run')text='thực hiện thao tác trong '+app;
 else if(c.operation==='inspect')text='kiểm tra '+app;
 else if(c.operation==='wait')text='chờ '+app+' sẵn sàng';
 else text='xử lý '+app;
 if(eventType==='started')return 'Đang '+text;
 if(outcome==='error')return 'Chưa thực hiện được bước '+text;
 if(c.verified&&c.target&&c.operation==='write')return 'Đã cập nhật ô '+c.target;
 if(c.operation==='write')return 'Đã thực hiện bước '+text+'; chưa xác nhận dữ liệu đích';
 return 'Đã '+text;
}
