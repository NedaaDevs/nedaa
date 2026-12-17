import { appendFileSync } from "@/utils/writeFileSync";

type Content = Parameters<typeof appendFileSync>[1];
type Recorded = { content: Content; append: boolean | undefined };

// A file that notes how each write was asked for.
const recordingFile = (calls: Recorded[]) => {
  const note = (content: Content, options?: { append?: boolean }) => {
    calls.push({ content, append: options?.append });
  };
  return {
    // expo-file-system 58: `write` lands after the caller moves on, `writeSync` blocks.
    withWriteSync: { write: note, writeSync: note },
    // expo-file-system 57: `write` blocks and `writeSync` does not exist.
    withoutWriteSync: { write: note },
  };
};

describe("appendFileSync", () => {
  it("asks writeSync to add the content to the end of the file", () => {
    const calls: Recorded[] = [];
    const file = recordingFile(calls);

    appendFileSync(file.withWriteSync, "later");

    expect(calls).toEqual([{ content: "later", append: true }]);
  });

  it("asks a blocking write to add the content when the file has no writeSync", () => {
    const calls: Recorded[] = [];
    const file = recordingFile(calls);

    appendFileSync(file.withoutWriteSync, "later");

    expect(calls).toEqual([{ content: "later", append: true }]);
  });
});
