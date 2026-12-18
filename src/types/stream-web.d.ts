// happy-dom 21's typings (the tab's tests) name `UnderlyingDefaultSource` from `node:stream/web`,
// which @types/node only exports from 25 on. It is the web streams type of the same name, which
// the DOM lib this project already loads defines, so this adds it to the module under that name.
type DomUnderlyingDefaultSource<R> = UnderlyingDefaultSource<R>

declare module 'node:stream/web' {
  type UnderlyingDefaultSource<R = any> = DomUnderlyingDefaultSource<R>
}
