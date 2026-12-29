import { $ } from "bun";
import easJson from "../eas.json";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";

// The profiles whose builds go to a store and take a new number.
const STORE_PROFILES = ["production", "production-hms"] as const;
export type StoreProfile = (typeof STORE_PROFILES)[number];

export const isStoreProfile = (profile: string): profile is StoreProfile =>
  STORE_PROFILES.some((storeProfile) => storeProfile === profile);

// EAS sets a counter only through a prompt, which needs a terminal.
const ANSWER_PROMPT = `
set timeout 90
spawn -noecho eas build:version:set -p $env(NUMBER_PLATFORM) --profile $env(NUMBER_PROFILE)
expect {
  "would you like to set" {}
  timeout { exit 1 }
  eof { exit 1 }
}
send "$env(NUMBER_VALUE)\\r"
expect {
  eof {}
  timeout { exit 1 }
}
exit [lindex [wait] 3]
`;

export const readBuildNumber = async (
  platform: PlatformTypeValue,
  profile: string
): Promise<number> => {
  const versions: { buildNumber?: string; versionCode?: string } =
    await $`eas build:version:get -p ${platform} --profile ${profile} --json --non-interactive`
      .quiet()
      .json();
  const raw = platform === PlatformType.IOS ? versions.buildNumber : versions.versionCode;
  const number = Number(raw);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`EAS has no whole build number for ${platform}: ${raw}`);
  }
  return number;
};

/** Makes the next build of `profile` take `number`. */
export const prepareBuildNumber = async (
  platform: PlatformTypeValue,
  profile: StoreProfile,
  number: number
): Promise<void> => {
  // autoIncrement adds one as the build starts.
  const counter = easJson.build[profile].autoIncrement ? number - 1 : number;
  if ((await readBuildNumber(platform, profile)) === counter) return;

  console.log(`Setting the ${platform} build number on EAS for build ${number}`);
  await $`expect -c ${ANSWER_PROMPT}`
    .env({
      ...process.env,
      NUMBER_PLATFORM: platform,
      NUMBER_PROFILE: profile,
      NUMBER_VALUE: String(counter),
    })
    .quiet()
    .nothrow();
  if ((await readBuildNumber(platform, profile)) !== counter) {
    throw new Error(
      `EAS did not store the number. Run "eas build:version:set -p ${platform} --profile ${profile}" and enter ${counter}.`
    );
  }
};
