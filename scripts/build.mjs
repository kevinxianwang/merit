import { cp, mkdir, copyFile } from 'node:fs/promises';
await cp('public','dist',{recursive:true});
await mkdir('dist/vendor',{recursive:true});
await copyFile('node_modules/@supabase/supabase-js/dist/umd/supabase.js','dist/vendor/supabase.js');
