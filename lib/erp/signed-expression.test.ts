import { describe, expect, it } from "vitest";
import { compileSignedExpression } from "./signed-expression";
import { requestedBusinessCalculation } from "./multi-business";

const signs = (text: string) => compileSignedExpression(text)?.map(({ family, coefficient }) => `${coefficient}:${family}`);

describe("bounded business expression compiler", () => {
  it("distributes subtraction over a parenthesized addition", () => {
    expect(signs("ventas menos (compras más costo de nómina)")).toEqual(["1:sales", "-1:purchases", "-1:payroll"]);
  });
  it("preserves a nested double subtraction", () => {
    expect(signs("ventas menos (compras menos (nómina más gastos))")).toEqual(["1:sales", "-1:purchases", "1:payroll", "1:expenses"]);
  });
  it("accepts symbolic operators and a signed leading group", () => {
    expect(signs("ventas-(compras+nómina)+gastos")).toEqual(["1:sales", "-1:purchases", "-1:payroll", "1:expenses"]);
    expect(signs("−(gastos + nómina) + ventas")).toEqual(["-1:expenses", "-1:payroll", "1:sales"]);
  });
  it("preserves natural Spanish shorthand and calendar annotations", () => {
    expect(signs("ventas menos compras y nómina")).toEqual(["1:sales", "-1:purchases", "-1:payroll"]);
    expect(signs("ventas menos(compras más nómina)")).toEqual(["1:sales", "-1:purchases", "-1:payroll"]);
    expect(signs("suma nómina e ingresos de punto de venta en 2026-09")).toEqual(["1:payroll", "1:pos"]);
    expect(signs("ventas menos (compras más nómina) últimos 3 meses")).toEqual(["1:sales", "-1:purchases", "-1:payroll"]);
    expect(signs("ventas menos (compras más nómina) de julio a septiembre 2026")).toEqual(["1:sales", "-1:purchases", "-1:payroll"]);
  });
  it("compiles a grouped expression with a separate percentage base", () => {
    expect(requestedBusinessCalculation("(gastos más costo de nómina) como porcentaje de ventas este mes")).toEqual({ terms: [{ family: "expenses", coefficient: 1 }, { family: "payroll", coefficient: 1 }], percentageOf: "sales" });
  });
  it.each(["ventas menos (compras más nómina", "ventas menos compras)", "ventas menos ()", "ventas menos (compras más)", "ventas menos más compras", "ventas (compras más nómina)", "ventas menos el doble de compras", "ventas menos compras * nómina", "ventas menos 10 más compras", "ventas menos ventas", "ventas menos (compras + eval(nómina))", "ventas--compras"])("rejects unsupported or ambiguous expression %s", (text) => {
    expect(compileSignedExpression(text)).toBeNull();
  });
  it("caps input size and nesting independently of model output", () => {
    expect(compileSignedExpression(`ventas menos ${"(".repeat(9)}compras${")".repeat(9)}`)).toBeNull();
    expect(compileSignedExpression(`ventas menos compras ${"x".repeat(501)}`)).toBeNull();
  });
});
