import {writeFile} from 'node:fs/promises'

const databaseId=process.env.CLOUDFLARE_D1_DATABASE_ID
if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(databaseId??'')){
  throw new Error('CLOUDFLARE_D1_DATABASE_ID must be a D1 database UUID.')
}

const config={
  name:'velvet-royale-casino',
  main:'dist/cloudflare/index.js',
  compatibility_date:'2026-12-21',
  compatibility_flags:['nodejs_compat'],
  workers_dev:true,
  assets:{
    directory:'./public',
    run_worker_first:['/api/*']
  },
  d1_databases:[{
    binding:'DB',
    database_name:'velvet-royale-casino',
    database_id:databaseId,
    migrations_dir:'drizzle'
  }]
}

await writeFile(new URL('../wrangler.jsonc',import.meta.url),JSON.stringify(config,null,2)+'\n')
