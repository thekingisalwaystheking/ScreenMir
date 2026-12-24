const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
for(const file of [...walk('src'),...walk('test'),...walk('scripts')].filter(x=>x.endsWith('.js'))){
  const checked=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});if(checked.status!==0)process.exit(1);
}
console.log('All JavaScript files passed syntax checks.');
