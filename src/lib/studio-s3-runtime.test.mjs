import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { isPocRoleIdentity, isPocTemporaryCredential, pocAccount, pocDeveloperArn } from "./studio-s3-config.ts";

test("AWS runtime refuses missing/expired identities and wrong roles before constructing data clients", async () => {
  const source = readFileSync(new URL("./studio-s3-runtime.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const mode of ["disabled", "sso-expired", "permanent", "wrong-role", "success"]) {
    let clients = 0;
    const roleNames = ["WtRBPOCUploadRole", "WtRBPOCVerifyRole", "WtRBPOCRegistryRole"];
    const exported = {};
    const mock = name => {
      if (name === "server-only") return {};
      if (name === "./studio-s3-config") return { isPocRoleIdentity, isPocTemporaryCredential,
        studioS3Config: () => mode === "disabled" ? null : { credentialSource: "sso", region: "eu-west-2", identities: roleNames.map(role => ({ profile: "wtrb-poc", arn: "arn:aws:iam::149706474776:role/" + role })) } };
      if (name === "@aws-sdk/credential-providers") return {
        fromSSO: options => { assert.equal(options.profile, "wtrb-poc"); return async () => ({}); },
        fromTemporaryCredentials: options => async () => {
          assert.equal(options.params.DurationSeconds, 900);
          if (mode === "sso-expired") throw Error("SSO login unavailable");
          return { accessKeyId: "mock-only", secretAccessKey: "mock-only", role: options.params.RoleArn,
            ...(mode === "permanent" ? {} : { sessionToken: "mock-only", expiration: new Date(Date.now() + 900_000) }) };
        },
      };
      if (name === "@aws-sdk/client-sts") return {
        GetCallerIdentityCommand: class {},
        STSClient: class {
          constructor(options) { this.options = options; }
          async send() {
            const credential = await this.options.credentials();
            return { Account: "149706474776", Arn: mode === "wrong-role" ? "arn:aws:iam::149706474776:root" :
              "arn:aws:sts::149706474776:assumed-role/" + credential.role.split("/").pop() + "/test" };
          }
        },
      };
      if (name === "@aws-sdk/client-s3") return { S3Client: class { constructor() { clients++; } } };
      if (name === "@aws-sdk/client-dynamodb") return { DynamoDBClient: class { constructor() { clients++; } } };
      if (name === "@aws-sdk/lib-dynamodb") return { DynamoDBDocumentClient: { from: client => client } };
      if (name === "./studio-s3") return { s3Media: clients => clients };
      throw Error("Unexpected dependency " + name);
    };
    new Function("require", "exports", code)(mock, exported);
    if (mode === "success") {
      await exported.studioS3(); await exported.studioS3();
      assert.equal(clients, 3, "verified connections are briefly reused rather than repeated per picker item");
    } else { await assert.rejects(exported.studioS3()); assert.equal(clients, 0); }
  }
});

test("browser-login provider validates its temporary source, assumes only three pinned roles and never tries SSO", async () => {
  const code = ts.transpileModule(readFileSync(new URL("./studio-s3-runtime.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const mode of ["success", "missing-login", "expired-source", "permanent-source", "root", "administrator", "foreign-account", "bad-role", "expired-role", "permanent-role"]) {
    let clients = 0, sourceReads = 0;
    const assumed = [], exported = {};
    const roles = ["Upload", "Verify", "Registry"].map(name => `arn:aws:iam::${pocAccount}:role/WtRBPOC${name}Role`);
    const temporary = { accessKeyId: "mock-only", secretAccessKey: "mock-only", sessionToken: "mock-only", expiration: new Date(Date.now() + 900_000) };
    const mock = name => {
      if (name === "server-only") return {};
      if (name === "./studio-s3-config") return { isPocRoleIdentity, isPocTemporaryCredential, pocAccount, pocDeveloperArn,
        studioS3Config: () => ({ credentialSource: "login", region: "eu-west-2", identities: roles.map(arn => ({ arn, profile: "wtrb-poc" })) }) };
      if (name === "@aws-sdk/credential-providers") return {
        fromSSO: () => { throw Error("SSO must never be invoked for browser login"); },
        fromLoginCredentials: options => {
          assert.equal(options.profile, "wtrb-poc");
          return async () => {
            sourceReads++;
            if (mode === "missing-login") throw Error("No cached login");
            if (mode === "permanent-source") return { accessKeyId: "mock-only", secretAccessKey: "mock-only" };
            return { ...temporary, source: true, ...(mode === "expired-source" ? { expiration: new Date(0) } : {}) };
          };
        },
        fromTemporaryCredentials: options => async () => {
          await options.masterCredentials();
          assert.equal(options.params.DurationSeconds, 900); assert.equal(options.clientConfig.region, "eu-west-2");
          assert.ok(roles.includes(options.params.RoleArn)); assumed.push(options.params.RoleArn);
          if (mode === "permanent-role") return { accessKeyId: "mock-only", secretAccessKey: "mock-only" };
          return { ...temporary, role: options.params.RoleArn, ...(mode === "expired-role" ? { expiration: new Date(0) } : {}) };
        },
      };
      if (name === "@aws-sdk/client-sts") return {
        GetCallerIdentityCommand: class {},
        STSClient: class {
          constructor(options) { this.options = options; }
          async send() {
            const value = typeof this.options.credentials === "function" ? await this.options.credentials() : this.options.credentials;
            if (value.source) return { Account: mode === "foreign-account" ? "000000000000" : pocAccount,
              Arn: mode === "root" ? `arn:aws:iam::${pocAccount}:root` : mode === "administrator" ? `arn:aws:iam::${pocAccount}:user/Administrator` : pocDeveloperArn };
            return { Account: pocAccount, Arn: `arn:aws:sts::${pocAccount}:assumed-role/${mode === "bad-role" ? "Other" : value.role.split("/").pop()}/test` };
          }
        },
      };
      if (name === "@aws-sdk/client-s3") return { S3Client: class { constructor() { clients++; } } };
      if (name === "@aws-sdk/client-dynamodb") return { DynamoDBClient: class { constructor() { clients++; } } };
      if (name === "@aws-sdk/lib-dynamodb") return { DynamoDBDocumentClient: { from: client => client } };
      if (name === "./studio-s3") return { s3Media: clients => clients };
      throw Error("Unexpected dependency " + name);
    };
    new Function("require", "exports", code)(mock, exported);
    if (mode === "success") {
      await exported.studioS3(); await exported.studioS3();
      assert.equal(clients, 3); assert.equal(sourceReads, 3); assert.deepEqual([...new Set(assumed)].sort(), [...roles].sort());
    } else {
      await assert.rejects(exported.studioS3(), undefined, mode); assert.equal(clients, 0);
      if (["missing-login", "expired-source", "permanent-source", "root", "administrator", "foreign-account"].includes(mode)) assert.equal(assumed.length, 0);
    }
  }
});
