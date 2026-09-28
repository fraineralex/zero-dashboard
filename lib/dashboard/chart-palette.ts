/** Application-owned colors cover the twelve series supported by analytical plans. */
const colors = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "var(--pie-6)", "var(--pie-11)", "var(--pie-4)", "var(--pie-8)", "var(--pie-9)", "var(--pie-10)", "var(--pie-5)", "var(--pie-7)", "var(--pie-12)"];
export const analyticalSeriesColor = (index: number) => colors[index % colors.length];
