import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNumber, validateAnswers } from "../../webroot/js/answers.js";
import { buildItems } from "../../webroot/js/items.js";
import { block } from "./fixtures.mjs";

const access = (values = {}) => ({ url: "", username: "", password: "", note: "", ...values });
const check = (target, value) => {
  const other = block("short_text", "Outra");
  return validateAnswers([target, other], { [target.id]: value, [other.id]: "ok" });
};

test("FORM-07 uma pergunta obrigatória sem resposta é recusada, em todos os tipos", () => {
  for (const type of ["short_text", "long_text", "password", "url", "number", "yes_no", "choice"]) {
    const question = block(type, "Pergunta", { required: true, options: ["A"] });
    const empty = ["yes_no", "choice"].includes(type) ? null : "";
    assert.deepEqual(check(question, empty), { [question.id]: "Preencha este campo." }, type);
    assert.deepEqual(check({ ...question, required: false }, empty), {}, type);
  }
  const required = block("access", "Hospedagem", { required: true });
  assert.deepEqual(check(required, access({ username: "ana" })), { [`${required.id}.password`]: "Preencha este campo." });
  assert.deepEqual(check(required, access({ password: "x" })), {});
});

test("FORM-07 responder Não a um sim/não obrigatório conta como resposta", () => {
  assert.deepEqual(check(block("yes_no", "Tem domínio?", { required: true }), false), {});
});

test("FORM-18 um valor inválido para o tipo do bloco é indicado no campo", () => {
  const cases = [
    ["url", "sem ponto", false], ["url", "ftp://exemplo.com", false], ["url", "javascript:alert(1)", false],
    ["url", "exemplo.com/painel", true], ["url", "https://exemplo.com", true],
    ["number", "doze", false], ["number", "1,2,3", false], ["number", "12345678901234567890", false],
    ["number", "1.234,56", true], ["number", "-7", true], ["number", "1.5,3", false], ["number", "1.50.000", false],
    ["url", `loja.com/${"a".repeat(1007)}`, true], ["url", `loja.com/${"a".repeat(1008)}`, false],
    ["choice", "C", false], ["choice", "B", true],
    ["short_text", "a".repeat(256), false], ["short_text", "a".repeat(255), true],
    ["long_text", "a".repeat(10001), false], ["password", "a".repeat(4097), false],
  ];
  for (const [type, value, valid] of cases) {
    const question = block(type, "Pergunta", { options: ["A", "B"] });
    assert.deepEqual(Object.keys(check(question, value)), valid ? [] : [question.id], `${type}: ${value.slice(0, 20)}`);
  }
  const target = block("access", "Hospedagem");
  assert.deepEqual(Object.keys(check(target, access({ url: "nada" }))), [`${target.id}.url`]);
});

test("FORM-18 respostas que somam mais de 50000 caracteres são recusadas antes do envio", () => {
  const blocks = Array.from({ length: 6 }, () => block("long_text", "Texto"));
  const fill = (length) => Object.fromEntries(blocks.map(({ id }) => [id, "a".repeat(length)]));
  assert.match(validateAnswers(blocks, fill(8334))[""], /50000/);
  assert.deepEqual(validateAnswers(blocks, fill(8333)), {});
});

test("FORM-18 um formulário opcional todo vazio não é enviado", () => {
  const question = block("short_text", "Pergunta");
  assert.deepEqual(validateAnswers([question], { [question.id]: "" }), { "": "Preencha ao menos uma resposta." });
});

test("FORM-26 as respostas fora dos Acessos viram um item só, com uma pergunta por campo", () => {
  const blocks = [
    block("short_text", "Empresa"), block("long_text", "Briefing"), block("password", "PIN"), block("url", "Site"),
    block("number", "Verba"), block("yes_no", "Tem blog?"), block("choice", "Plano", { options: ["A", "B"] }),
    block("heading", "Dados"), block("access", "Hospedagem"), block("short_text", "Sem resposta"),
  ];
  const [company, brief, pin, site, budget, blog, plan, heading, hosting, empty] = blocks.map(({ id }) => id);
  const items = buildItems({ name: "Site novo", blocks }, {
    [company]: "Loja", [brief]: "Linha 1\nLinha 2", [pin]: "1234", [site]: "loja.com", [budget]: "1.500,50",
    [blog]: false, [plan]: "B", [heading]: null, [hosting]: access({ password: "x" }), [empty]: "",
  }, new Date("2026-12-30T01:30:00Z"));

  assert.deepEqual(items.map(({ block_id, use }) => [block_id, use]), [[hosting, "access"], [null, "answers"]]);
  const { metadata, secret } = items[1];
  // 01:30 UTC ainda é dia 29 em São Paulo.
  assert.equal(metadata.name, "Formulário: Site novo - 29/12/2026");
  assert.deepEqual(metadata.custom_fields.map(({ type, metadata_key }) => [type, metadata_key]), [
    ["text", "Empresa"], ["text", "Briefing"], ["password", "PIN"], ["uri", "Site"],
    ["number", "Verba"], ["boolean", "Tem blog?"], ["text", "Plano"],
  ]);
  assert.deepEqual(secret.custom_fields.map(({ type, secret_value }) => [type, secret_value]), [
    ["text", "Loja"], ["text", "Linha 1\nLinha 2"], ["password", "1234"], ["uri", "https://loja.com"],
    ["number", 1500.5], ["boolean", false], ["text", "B"],
  ]);
  assert.deepEqual(metadata.custom_fields.map(({ id }) => id), secret.custom_fields.map(({ id }) => id));
  assert.equal(new Set(metadata.custom_fields.map(({ id }) => id)).size, 7);
  assert.ok(!JSON.stringify(metadata).includes("Loja"));
});

test("FORM-18 o limite do endereço de um Acesso conta o https:// que será gravado", () => {
  const hosting = block("access", "Hospedagem");
  assert.deepEqual(check(hosting, access({ url: `loja.com/${"a".repeat(1007)}` })), {});
  assert.deepEqual(check(hosting, access({ url: `loja.com/${"a".repeat(1008)}` })), { [`${hosting.id}.url`]: "Use no máximo 1024 caracteres." });
});

test("FORM-26 um número com ponto de milhar é gravado com o valor inteiro", () => {
  const typed = ["1.500", "10.000", "-1.234.567", "1.500,00", "1.5", "0.500", "1500", "2,5"];
  assert.deepEqual(typed.map(parseNumber), [1500, 10000, -1234567, 1500, 1.5, 0.5, 1500, 2.5]);
});

test("FORM-43 o endereço de um Acesso aceita FTP e SFTP e é gravado com o protocolo certo", () => {
  const ftp = block("access", "FTP ou SFTP");
  const saved = (url) => {
    const values = { [ftp.id]: access({ url, password: "x" }) };
    assert.deepEqual(validateAnswers([ftp], values), {}, url);
    return buildItems({ name: "Acessos", blocks: [ftp] }, values, new Date())[0].metadata.uris;
  };
  for (const [typed, stored] of [
    ["ftp://loja.com", "ftp://loja.com"], ["sftp://loja.com:2222/public", "sftp://loja.com:2222/public"],
    ["ftp.loja.com", "ftp://ftp.loja.com"], ["sftp.loja.com:22", "sftp://sftp.loja.com:22"], ["loja.com", "https://loja.com"],
  ]) assert.deepEqual(saved(typed), [stored]);

  for (const url of ["javascript://loja.com", "file://loja.com/x", "ssh://loja.com"]) {
    assert.deepEqual(Object.keys(check(ftp, access({ url }))), [`${ftp.id}.url`], url);
  }
  const site = block("url", "Site");
  assert.deepEqual(Object.keys(check(site, "ftp://loja.com")), [site.id]);
});
