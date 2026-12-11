/** Default liability waiver offered by the setup wizard. Organizers can edit it before creating the league. */
export function defaultWaiverText(leagueName: string, organizer: string) {
  const league = leagueName.trim() || "the League";
  const org = organizer.trim() || "the League organizers";
  return `WAIVER, RELEASE OF LIABILITY AND ASSUMPTION OF RISK

League: ${league}
Organizer: ${org}

1. Voluntary participation. I am voluntarily participating in games, practices, tournaments and related activities ("Activities") organized by ${org}. I confirm that I am physically fit to take part and have no medical condition that would make my participation unsafe, or that I have consulted a physician before participating.

2. Assumption of risk. I understand that sports involve inherent risks, including but not limited to falls, collisions, sprains, fractures, concussions, heat-related illness, and in rare cases permanent disability or death. I knowingly and voluntarily assume all such risks, both known and unknown.

3. Release of liability. To the fullest extent permitted by law, I release, waive and hold harmless ${org}, its officers, volunteers, sponsors, venue owners, referees and officials from any claim, demand or liability for injury, illness, loss or damage arising from my participation, except where caused by their gross negligence or wilful misconduct.

4. Medical treatment. I authorize the organizers to obtain emergency medical treatment for me if I am injured or ill and unable to consent. I accept responsibility for the cost of such treatment.

5. Rules and conduct. I agree to follow the League's rules, the instructions of officials and the code of conduct. The organizers may suspend or remove any participant for unsafe or unsportsmanlike behaviour.

6. Photos and media. I consent to being photographed or recorded during the Activities, and to the use of these images, my name and my game statistics on the League's website, public portal, social media and promotional materials, without compensation.

7. Data privacy consent (Republic Act No. 10173 — Data Privacy Act of 2012). I consent to ${org} collecting, recording, storing and processing my personal information — including my name, contact details, date of birth, eligibility documents, emergency contact and game statistics — for the purposes of registration, eligibility verification, scheduling, communication, safety and publishing results. I understand that sensitive personal information and eligibility documents will be accessible only to authorized League staff, will be kept only for as long as necessary for these purposes, and will not be sold or shared with third parties except where required by law. I am aware of my rights as a data subject under the Data Privacy Act, including the right to be informed, to access, to correct, to object to processing, and to request erasure or blocking of my personal data, and that I may exercise these rights by contacting the League organizers.

8. Minors. If the participant is under 18 years of age, the parent or legal guardian signing below agrees to these terms on the participant's behalf.

I have read this document, understand its contents, and sign it voluntarily.`;
}
