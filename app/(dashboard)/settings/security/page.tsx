import { SecuritySettings } from "@/components/settings/SecuritySettings";
import { InactivityTimeoutSetting } from "@/components/security/InactivityTimeoutSetting";

export default function SecurityPage() {
  return (
    <>
      <SecuritySettings />
      <InactivityTimeoutSetting />
    </>
  );
}
