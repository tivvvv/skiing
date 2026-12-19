import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const options={bundle:true,write:false,loader:{'.png':'dataurl','.bin':'binary'},
  target:['safari16','chrome108','firefox112'],minify:true,legalComments:'inline'}
const worker=await build({...options,entryPoints:['src/prepare.worker.js']})
const result=await build({...options,entryPoints:['src/main.js'],
  define:{PREPARE_WORKER:JSON.stringify(worker.outputFiles[0].text)}})
const read=p=>readFile(p,'utf8')
const css=(await Promise.all(['style','range','atlas','arrival'].map(name=>read('src/'+name+'.css')))).join('\n')
const html=(await read('src/shell.html'))
  .replace('/*STYLE*/',()=>''+css)
  .replace('/*SCRIPT*/',()=>result.outputFiles[0].text.replaceAll('</script','<\\/script'))
await writeFile('index.html',html+'\n<!--\n'+await read('assets/NOTICE.txt')+'\n'+await read('node_modules/three/LICENSE')+'\n-->\n')
