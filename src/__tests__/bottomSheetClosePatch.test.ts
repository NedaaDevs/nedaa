import { BUILDS, readBuild } from "@/test-helpers/bottomSheetBuilds";

// The close rules the patch adds to gorhom, in every copy a bundler can
// resolve. Metro loads src; jest and other bundlers load lib.

const modal = (dir: string, ext: string) =>
  readBuild(dir, `bottomSheetModal/BottomSheetModal.${ext}`);
const sheet = (dir: string, ext: string) => readBuild(dir, `bottomSheet/BottomSheet.${ext}`);

// Status names as each build spells them, with or without a module prefix.
const STATUS = "(?:_constants\\.)?MODAL_STATUS";
const SOURCE = "(?:_constants\\.)?ANIMATION_SOURCE";
const ANIMATION = "(?:_constants\\.)?ANIMATION_STATUS";

describe.each(BUILDS)("the bottom sheet close patch in $dir", ({ dir, ext }) => {
  it("lets a dismiss cancel a present waiting for its frame", () => {
    const code = modal(dir, ext);
    expect(code).toMatch(/presentFrameRef\.current = requestAnimationFrame\(/);
    expect(code).toMatch(/cancelAnimationFrame\(presentFrameRef\.current\)/);
  });

  it("cancels the present frame in a dismiss", () => {
    expect(modal(dir, ext)).toMatch(
      /cancelAnimationFrame\(presentFrameRef\.current\);\s*presentFrameRef\.current = null;/
    );
  });

  it("forgets the present frame once it runs", () => {
    expect(modal(dir, ext)).toMatch(
      /presentFrameRef\.current = requestAnimationFrame\(\(\) => \{\s*presentFrameRef\.current = null;/
    );
  });

  it("keeps one present frame at a time", () => {
    expect(modal(dir, ext)).toMatch(
      /cancelAnimationFrame\(presentFrameRef\.current\);[\s\S]{0,200}presentFrameRef\.current = requestAnimationFrame\(/
    );
  });

  it("marks the modal unmounted as soon as it unmounts itself", () => {
    expect(modal(dir, ext)).toMatch(
      /hadReactMount = mountRef\.current;[\s\S]{0,200}?mountRef\.current = false;/
    );
  });

  it("unmounts a modal dismissed before it was presented", () => {
    expect(modal(dir, ext)).toMatch(
      new RegExp(
        `\\[\\s*${STATUS}\\.INITIAL,\\s*${STATUS}\\.CLOSED,\\s*${STATUS}\\.MINIMIZED,?\\s*\\]`
      )
    );
  });

  it("leaves a portal nothing to do once its modal unmounted itself", () => {
    expect(modal(dir, ext)).toMatch(/if \(!mountRef\.current\) \{\s*return;\s*\}/);
  });

  it("takes a sheet that has not moved yet along with its owner", () => {
    expect(modal(dir, ext)).toMatch(
      new RegExp(`=== ${STATUS}\\.INITIAL\\) \\{\\s*unmount\\(\\);\\s*return;`)
    );
  });

  it("keeps a forced close through a stopped animation", () => {
    expect(sheet(dir, ext)).toMatch(/isForcedClosing: state\.isForcedClosing/);
  });

  it("sends a pan released during a forced close to the closed detent", () => {
    expect(sheet(dir, ext)).toMatch(
      new RegExp(
        `source === ${SOURCE}\\.GESTURE &&\\s*animatedAnimationState\\.get\\(\\)\\.isForcedClosing` +
          `[\\s\\S]{0,200}position\\s*=\\s*animatedDetentsState\\.get\\(\\)\\.closedDetentPosition` +
          `\\s*\\?\\?\\s*position;`
      )
    );
  });

  it("retries a forced close that no running animation carries", () => {
    expect(sheet(dir, ext)).toMatch(
      new RegExp(`isForcedClosing && status === ${ANIMATION}\\.RUNNING`)
    );
  });
});
