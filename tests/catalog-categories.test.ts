import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryTree,categoryCode} from '../app/services/catalog-categories';
import {catalogSearchQuery} from '../app/services/catalog.server';
test('hierarchy aggregates counts while retaining distinct category IDs at the same path',()=>{
 const tree=categoryTree([{id:'aa-1',path:'Equipment > Refrigeration',count:4},{id:'aa-2',path:'Equipment > Tables',count:6},{id:'aa-3',path:'Equipment > Tables',count:2},{id:'bad:query',path:'Invalid',count:99}]);
 assert.equal(tree.length,1); assert.equal(tree[0].count,12);
 assert.equal(tree[0].children[1].count,8); assert.equal(tree[0].children[1].direct.length,2);
});
test('native Shopify category filter accepts taxonomy IDs and rejects injected query syntax',()=>{
 assert.equal(categoryCode('gid://shopify/TaxonomyCategory/aa-1-2'),'aa-1-2');
 assert.equal(catalogSearchQuery('','','','aa-1-2'),'category_id:"aa-1-2"');
 assert.throws(()=>catalogSearchQuery('','','','aa-1 OR status:active'),/valid Shopify category/);
});
