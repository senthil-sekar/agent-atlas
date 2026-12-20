import { expect, it } from 'vitest';
import { buildAtlas } from '../src/build.js';
import { project } from './helpers.js';

it('keeps the primary Service name and resolves only declared peer addresses', () => {
  const service = (name: string, app: string) => `apiVersion: v1
kind: Service
metadata: {name: ${name}}
spec: {selector: {app: ${app}}}`;
  const deploy = (app: string, env: string) => `apiVersion: apps/v1
kind: Deployment
metadata: {name: ${app}}
spec:
  template:
    metadata: {labels: {app: ${app}}}
    spec:
      containers:
        - image: ${app}
          env: ${env}`;
  const dir = project({ 'app.yaml': [
    service('web-public', 'web'), service('web', 'web'), service('cart', 'cart'),
    deploy('web', JSON.stringify([
      ['CART_SERVICE_ADDR', 'cart:7070'], ['SELF_ADDR', 'web:80'],
      ['UNKNOWN_ADDR', 'missing:88'], ['BIND_ADDR', 'localhost:8080'],
    ].map(([name, value]) => ({ name, value })))),
    deploy('cart', '[{name: WEB_ADDRESS, value: "web:65536"}, {name: NOTE, value: "web:80"}]'),
  ].join('\n---\n') });
  const { atlas } = buildAtlas(dir);
  expect(atlas.edges).toEqual([{ from: 'web', to: 'cart', kind: 'calls', sources: ['k8s'] }]);
  expect(atlas.nodes.map(n => n.id)).toEqual(['cart', 'web']);
});
