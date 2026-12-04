import {defineConfig} from 'vite';
export default defineConfig({
  server:{host:'127.0.0.1',port:8790,strictPort:true,proxy:{'/staff':'http://127.0.0.1:8787'}},
});
