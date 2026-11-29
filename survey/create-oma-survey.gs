/**
 * ỌMA survey — creates the Google Form in YOUR Google account.
 *
 * How to use:
 *   1. Go to https://script.google.com and click "New project".
 *   2. Delete what is there, paste ALL of this file, and click Save.
 *   3. Click Run (▶). Google asks for permission the first time: allow it.
 *   4. Open "Execution log" at the bottom: it shows two links —
 *      the link to SHARE with people, and the link to EDIT the form.
 */
function createOmaSurvey() {
  const APP_LINK = 'https://oma-goodcare.vercel.app';

  const form = FormApp.create('ỌMA: How much time do you spend at the hospital?');
  form.setDescription(
    'A 2-minute survey for a student project. ỌMA (Good Care) is an app that helps people ' +
    'spend less time waiting at hospitals and clinics. Your answers are anonymous.\n\n' +
    'See the app: ' + APP_LINK
  );
  form.setCollectEmail(false);
  form.setConfirmationMessage('Thank you! You can try ỌMA any time at ' + APP_LINK);

  const choice = (title, options) =>
    form.addMultipleChoiceItem().setTitle(title).setChoiceValues(options).setRequired(true);

  choice('How often do you go to the hospital or clinic?', [
    'Every week', 'Every month', 'A few times a year', 'Rarely',
  ]);
  choice('On a normal visit, how long do you spend at the hospital (from arriving to leaving)?', [
    'Less than 1 hour', '1 – 2 hours', '2 – 4 hours', 'Half a day', 'The whole day',
  ]);
  choice('How long do you usually wait before you see the doctor?', [
    'Less than 30 minutes', '30 minutes – 1 hour', '1 – 2 hours', 'More than 2 hours',
  ]);
  choice('Have you ever missed work, school or lectures because of waiting at the hospital?', [
    'Yes, often', 'Sometimes', 'Never',
  ]);
  choice('Have you ever left the hospital without seeing a doctor because the wait was too long?', [
    'Yes, more than once', 'Yes, once', 'No',
  ]);
  form.addCheckboxItem()
    .setTitle('What is the hardest part of waiting? (pick all that apply)')
    .setChoiceValues([
      'Not knowing how long I will wait', 'Missing work, school or lectures',
      'Crowded waiting room', 'People jumping the line', 'Losing my place if I step out',
    ])
    .setRequired(true);
  choice('Would you prefer to book a time on a set day, come at that time, and see the doctor?', [
    'Yes', 'Maybe', 'No, I prefer to just walk in',
  ]);
  choice('Would it help to see on your phone how many people are ahead of you and when you will be seen?', [
    'Yes, a lot', 'A little', 'No',
  ]);
  choice(
    'To stop people booking a time and not showing up, ỌMA holds a small ₦300 deposit. It counts towards your fee ' +
    'when you are seen, and you get it back if you cancel at least 2 hours before. Would you be okay with this?',
    ['Yes', 'Maybe', 'No']
  );
  choice('Would you use an app like ỌMA to book your hospital visits?', ['Yes', 'Maybe', 'No']);
  form.addScaleItem()
    .setTitle('Please try the app here: ' + APP_LINK + '  —  How easy was it to use? (skip if you did not try it)')
    .setBounds(1, 5).setLabels('Very hard', 'Very easy')
    .setRequired(false);
  form.addParagraphTextItem()
    .setTitle('Anything else you would like hospitals to change about waiting? (optional)')
    .setRequired(false);

  Logger.log('SHARE this link with people:  ' + form.getPublishedUrl());
  Logger.log('EDIT the form here:           ' + form.getEditUrl());
}

// Update the form that already exists (same link). Safe to run more than once.
function updateOmaSurvey() {
  const form = FormApp.openById('1GqSNEB8nghsxHpxJRq4_3QY2VRLbEKTVjYeEvspx3RQ');
  const items = form.getItems();
  const find = (part) => items.find((i) => i.getTitle().indexOf(part) !== -1);

  const use = find('Would you use an app like');
  if (use) use.setTitle('Would you use an app like ỌMA to book your hospital visits, to reduce queues and long waiting hours?');

  const last = find('Anything else you would like hospitals') || find('tell us about your last hospital visit');
  if (last) last.setTitle('In one sentence, tell us about your last hospital visit. (optional)');

  if (!find('Do you have a smartphone') && use) {
    const phone = form.addMultipleChoiceItem()
      .setTitle('Do you have a smartphone with internet?')
      .setChoiceValues(['Yes', 'Sometimes (data runs out)', 'No'])
      .setRequired(true);
    form.moveItem(phone.getIndex(), use.getIndex());
  }
  form.getItems().forEach((i, n) => Logger.log((n + 1) + '. ' + i.getTitle()));
}

// Second update (same link). Safe to run more than once.
function updateOmaSurvey2() {
  const form = FormApp.openById('1GqSNEB8nghsxHpxJRq4_3QY2VRLbEKTVjYeEvspx3RQ');
  const find = (part) => form.getItems().find((i) => i.getTitle().indexOf(part) !== -1);

  // The deposit only holds the spot; it is not part of the fee.
  const dep = find('₦300 deposit');
  if (dep) dep.setTitle('To stop people booking a time and not showing up, ỌMA holds a small ₦300 deposit to keep your spot. It is not part of your fee: you get it back after you are seen, or if you cancel at least 2 hours before. You only lose it if you don\'t show up. Would you be okay with this?');

  // Doctor not available, right after "left without seeing a doctor".
  if (!find('doctor is not available')) {
    const left = find('left the hospital without seeing a doctor');
    const q = form.addMultipleChoiceItem()
      .setTitle('Have you ever waited at the hospital and then been told the doctor is not available, or to come back another day?')
      .setChoiceValues(['Yes, more than once', 'Yes, once', 'No'])
      .setRequired(true);
    if (left) form.moveItem(q.getIndex(), left.getIndex() + 1);
  }

  // After "How easy was it to use?": overall rating, then what was hardest.
  const easy = find('How easy was it to use');
  if (easy && !find('Overall, how would you rate')) {
    const rate = form.addScaleItem()
      .setTitle('Overall, how would you rate ỌMA? (skip if you did not try it)')
      .setBounds(1, 5).setLabels('Poor', 'Excellent')
      .setRequired(false);
    form.moveItem(rate.getIndex(), easy.getIndex() + 1);
    const hard = form.addCheckboxItem()
      .setTitle('If you tried the app, what was hardest? (optional)')
      .setChoiceValues(['Understanding what the app does', 'Signing up', 'Finding a hospital', 'Booking a time', 'Nothing, it was easy'])
      .setRequired(false);
    form.moveItem(hard.getIndex(), rate.getIndex() + 1);
  }
  form.getItems().forEach((i, n) => Logger.log((n + 1) + '. ' + i.getTitle()));
}

// Third update (same link): question 4 asks about missing anything important, not only work or school.
function updateOmaSurvey3() {
  const form = FormApp.openById('1GqSNEB8nghsxHpxJRq4_3QY2VRLbEKTVjYeEvspx3RQ');
  const q = form.getItems().find((i) => i.getTitle().indexOf('Have you ever missed') === 0);
  if (q) q.setTitle('Have you ever missed something important (work, school, lectures or other plans) or lost your whole day because of waiting at the hospital?');
  form.getItems().forEach((i, n) => Logger.log((n + 1) + '. ' + i.getTitle()));
}

// Fourth update (same link): clearer live-queue question.
function updateOmaSurvey4() {
  const form = FormApp.openById('1GqSNEB8nghsxHpxJRq4_3QY2VRLbEKTVjYeEvspx3RQ');
  const q = form.getItems().find((i) => i.getTitle().indexOf('Would it help to see') === 0);
  if (q) q.setTitle('Would it help to see a live queue on your phone, showing your place in line and when you will be seen?');
  form.getItems().forEach((i, n) => Logger.log((n + 1) + '. ' + i.getTitle()));
}
