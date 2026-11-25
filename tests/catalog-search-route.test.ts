import test from 'node:test';
import assert from 'node:assert/strict';
import {matchRoutes} from 'react-router';
import routes from '../app/routes';
test('typing suggestions resolve to the authenticated resource loader instead of a 404',()=>{
 const matches=matchRoutes(routes as any,'/app/catalog-search?q=QA-00001');
 assert.equal((matches?.at(-1)?.route as any)?.file,'routes/app.catalog-search.tsx');
});

test('library questions resolve to their authenticated route',()=>{
 const matches=matchRoutes(routes as any,'/app/library-tests');
 assert.equal((matches?.at(-1)?.route as any)?.file,'routes/app.library-tests.tsx');
});
