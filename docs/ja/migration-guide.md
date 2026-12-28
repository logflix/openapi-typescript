---
title: openapi-typescript からの移行
description: オリジナルの openapi-typescript パッケージからこのフォークへの移行
---

# openapi-typescript からの移行

このガイドは、オリジナルの `openapi-typescript` 7.x または `openapi-fetch` 0.17.x を使用しているプロジェクト向けです。それより古いバージョンの場合は、まず[オリジナルのマイグレーションガイド](https://openapi-ts.dev/migration-guide)に従って、これらのバージョンに更新してください。

## パッケージの置き換え

| オリジナル                   | このフォーク                          |
| :--------------------------- | :------------------------------------ |
| `openapi-typescript`         | `@logflix/openapi-typescript`         |
| `openapi-fetch`              | `@logflix/openapi-fetch`              |
| `openapi-typescript-helpers` | `@logflix/openapi-typescript-helpers` |

使用しているオリジナルのパッケージをアンインストールし、対応するパッケージをインストールします：

```bash
npm uninstall openapi-typescript openapi-fetch
npm i @logflix/openapi-fetch
npm i -D @logflix/openapi-typescript
```

次に、インポートを更新します：

```diff
- import createClient from "openapi-fetch";
+ import createClient from "@logflix/openapi-fetch";
```

コマンド名は `openapi-typescript` のままなので、スクリプトの変更は不要です。もう一度実行して、生成された型を更新してください。

::: warning

`npx openapi-typescript` でこのフォークが実行されるのは、プロジェクトにインストールされている場合だけです。インストールされていない場合、npx はオリジナルのパッケージをダウンロードします。インストールせずにフォークを実行するには、`npx @logflix/openapi-typescript` を使用してください。

:::

`openapi-react-query` と `swr-openapi` はこのフォークに含まれておらず、オリジナルの `openapi-fetch` に依存しています。これらを使用している場合は、`openapi-fetch` も残しておいてください。

## Node.js と ES モジュール

`@logflix/openapi-typescript` には Node.js 26 以降が必要です。これは型を生成する環境だけの要件で、アプリの実行環境には影響しません。

すべてのパッケージは ESM のみで提供されます。Node.js 20.19、22.12 以降では `require()` も引き続き使用できますが、メインの関数を取得するには `default` プロパティが必要です：

```diff
- const createClient = require("openapi-fetch");
+ const { default: createClient } = require("@logflix/openapi-fetch");
```

CommonJS の TypeScript プロジェクトでは、`module` を `nodenext` または `node20` に設定してください。`node16` と `node18` ではエラーになります。

Jest はデフォルトでは `node_modules` の ES モジュールを読み込まず、「Must use import to load ES Module」というエラーになります。`NODE_OPTIONS=--experimental-vm-modules` を指定して実行するか、Babel でパッケージを変換してください：

```js
// jest.config.js
module.exports = {
  transform: { "\\.m?js$": "babel-jest" },
  transformIgnorePatterns: ["/node_modules/(?!(\\.pnpm|@logflix)/)"],
};
```

## openapi-fetch

### レスポンスとエラー

`@logflix/openapi-fetch` 0.19.0 以降、メソッドはデータを直接返します。レスポンスが `2xx` でない場合は、`error` を返す代わりに `ResponseError` をスローします：

```diff
- const { data, error } = await client.GET("/url");
- if (error) {
-   showError(error);
- }
+ try {
+   const data = await client.GET("/url");
+ } catch (error) {
+   if (!(error instanceof ResponseError)) throw error;
+   showError(error.body as MethodError<typeof client, "get", "/url">);
+ }
```

`ResponseError` と `MethodError` 型は `@logflix/openapi-fetch` からインポートします。エラーのプロパティと、成功したレスポンスのヘッダーを読み取る方法については、[Response（英語）](/openapi-fetch/#response)を参照してください。

`FetchResponse` 型は `ResponseData` に置き換えられ、`MaybeOptionalInit` は削除されました。

### リクエストのオプションとパラメータ

- 0.19.0 以降、未知のリクエストオプション、パスパラメータ、クエリパラメータは型エラーになります。`Request` に独自のプロパティを渡すには、[型を宣言してください（英語）](/openapi-fetch/api#fetch-options)。
- 0.20.0 以降、`text/plain` だけを返す場合など、成功したレスポンスに JSON がない操作では `parseAs` が必須になります。[`parseAs: "text"`（英語）](/openapi-fetch/api#parseas)のように、読み取る形式を指定してください。
- 0.19.0 以降、パスパラメータがない場合や、`undefined` または `null` の場合は、`/users/{id}` のような URL にリクエストを送信する代わりにエラーをスローします。
- `..` のように、リクエストを別のエンドポイントやホストに送信してしまうパスパラメータは、エラーをスローします。
- クエリパラメータの名前はエンコードされます。自分でエンコードしていた場合は、エンコードせずに渡してください。

## openapi-typescript

### 生成される型

`allOf` のメンバーが `required` に指定したプロパティは、別のメンバーで定義されていても必須になります。外部参照の名前が衝突した場合、コンポーネントのキーに `-2` のような数字の接尾辞が付くことがあります。

### Redocly の設定

ジェネレーターは Redocly 2 を使用します。Redocly 2 では一部の設定オプション、プラグイン、ルールが変更されています。[Redocly v2 の移行ガイド](https://redocly.com/docs/cli/guides/migrate-to-v2)を参照してください。

`@theme/plugin.js` は、Redocly の設定ファイルがある場合にのみ実行されます。引き続き使用するには、同じ場所に `redocly.yaml` を追加してください。

### 標準入力やメモリから渡すスキーマ

次の変更は、CLI の標準入力と、Node.js API に `URL` 以外を渡す場合に適用されます：

- スキーマが参照できるローカルファイルは、作業ディレクトリ（`cwd`）の親フォルダ以下のものだけです。
- 標準入力、`Buffer`、ストリームの内容が URL の場合、その URL は読み込まれなくなりました。代わりに URL 自体を渡してください。

### Node.js API

`transform()` などで AST ノードを作成または変更する場合は、このパッケージから `ts` をインポートしてください。別のバージョンの TypeScript で作成したノードは動作しない可能性があります。

```diff
- import ts from "typescript";
+ import { ts } from "@logflix/openapi-typescript";
```

`redocly` オプションを渡す場合は、`@redocly/openapi-core` 2.98.0 以降の 2.x で設定を作成または読み込んでください（[例（英語）](/node#redoc-config)）。

---

すべての変更点については、[openapi-typescript](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-typescript/CHANGELOG.md) と [openapi-fetch](https://github.com/logflix/openapi-typescript/blob/main/packages/openapi-fetch/CHANGELOG.md) の変更履歴を参照してください。このガイドに不足があれば、[Issue を作成](https://github.com/logflix/openapi-typescript/issues)してください。
