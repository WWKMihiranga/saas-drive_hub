# DriveHub LK — manual test guide

This guide walks through every procedure in DriveHub, role by role. Each section says what to do, what you should see, and what the system must refuse. Tick the boxes as you go.

Work through it in order the first time. Later sections reuse the students, lessons and payments you create in earlier ones.

---

## 0. Before you start

### 0.1 Start the system

| What | Command (from the folder) | Check |
| --- | --- | --- |
| Database + API | `backend/` → `pnpm dev` | It starts Postgres in Docker, builds the API and serves it on `http://localhost:8080/api/v1` |
| Web app | `frontend/` → `pnpm dev` | It serves the app on `http://localhost:3000` |

- `frontend/.env.local` must have `NEXT_PUBLIC_DATA_SOURCE=api` and `NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1`. Without them the app runs on built-in demo data and nothing is saved.
- The API has no watch mode. After pulling or changing backend code, stop it and run `pnpm dev` again.
- To start over with clean demo data, run the API once with `--drivehub.seed.reset-on-start=true`. This **wipes every school, student and payment**.

### 0.2 Sign-in details (local only)

| Role | How to sign in |
| --- | --- |
| Student | Dilini Fernando, mobile `072 564 8768` |
| School owner (Lanka Drive Academy) | Pradeep Rodrigo, mobile `077 100 0001` |
| Instructor (Lanka Drive Academy) | Chandani Perera, mobile `077 100 0002` |
| Front desk (Lanka Drive Academy) | Nirosha Silva, mobile `077 100 0003` |
| Platform admin | `admin@drivehub.lk` / `drivehub-admin` |

- Every SMS code is **246810** locally.
- The login page also has one-tap demo buttons for each role.
- Codes expire after 5 minutes.
- Locally, SMS messages are not really sent. To see what *would* have been sent, open `http://localhost:8080/api/v1/dev/outbox`.

### 0.3 Devices to test on

Repeat the **★ marked** checks on all three:

- **Phone**: Chrome DevTools, iPhone 12/13 (390 px wide);
- **Tablet**: iPad (768 px);
- **Desktop**: 1366 px or wider.

For dark mode, switch your OS to dark (or use DevTools → Rendering → `prefers-color-scheme: dark`).

On every page, in both modes, check that:

- [ ] no part of the page scrolls sideways;
- [ ] text is readable, and no grey-on-grey or white-on-white;
- [ ] buttons and icons are not the same colour as their background;
- [ ] the page doesn't stutter when scrolling. To check on a weak device, use DevTools → Performance → CPU 4× slowdown.

---

## 1. Public website (not signed in)

### 1.1 Home ★
1. Open `/`.
   - [ ] The hero, search box, featured schools and "how it works" show.
   - [ ] No broken images.
2. Type a town (for example "Colombo") in the search and submit.
   - [ ] It opens `/schools/` with that town filled in.

### 1.2 Find a school ★
1. On `/schools/`, use each filter: town, vehicle class (A, B, B1, C), price, rating, and language.
   - [ ] The list and the count update each time.
   - [ ] Clearing the filters brings every school back.
2. Pick a filter combination that matches nothing.
   - [ ] A friendly "no schools" message shows, not an empty page.
3. Check the pending school.
   - [ ] **Pearl City Heavy Vehicle School is not listed**, because it is still waiting for admin approval.

### 1.3 School profile ★
1. Open Lanka Drive Academy.
   - [ ] Every tab works: packages, instructors, vehicles, reviews, branches/location.
2. Check the packages.
   - [ ] Hidden packages don't show. For example, Hill Country's Motorcycle package is hidden.
   - [ ] Prices show as `Rs 00,000`.
3. Press **Enrol** on a package.
   - [ ] The enrol flow opens with that package already chosen.

### 1.4 Licence guide and credits
1. Open `/licence-guide/`.
   - [ ] The steps from medical to licence read correctly.
   - [ ] The ages are right: written test from 17, trial from 18, heavy vehicle from 21.
2. Open `/credits/`.
   - [ ] Image and animation credits are listed.

### 1.5 For schools: demo request and registration
1. On `/for-schools/`, press **Request a demo** and fill in the form.
   - [ ] A thank-you message shows.
   - [ ] The request later appears for the admin (§7.1).
2. Press **Register your school** and enter the school details and the owner's mobile, then **Send code** and enter `246810`.
   - [ ] A message says the school is waiting for approval.
   - [ ] The school does not appear in search yet.
3. Negative checks:
   - [ ] A wrong code shows an error and does not register.
   - [ ] An empty required field is flagged next to the field.

---

## 2. Online enrolment (a new learner)

Use a new phone number that is not in the system, for example `077 555 0101`.

### 2.1 Step 1: package and starting point ★
1. Open a school → **Enrol**, and pick a package.
   - [ ] The picked card is highlighted with a **"Selected"** label (there is no Choose button).
   - [ ] The step bar sticks to the top while scrolling (navy in light mode, slate in dark mode).
2. Choose a starting point, one of each in different runs:
   - **Starting from the medical**;
   - **"I have my medical"**: enter the medical date;
   - **"I have my learner's permit"**: enter the permit date.
3. Check the dates are validated.
   - [ ] A medical older than **6 months** is refused.
   - [ ] A permit older than **18 months** is refused.
   - [ ] A date in the future is refused.
4. For a heavy-vehicle package (class C), you must give a prior licence category and date.
   - [ ] A licence held for less than **2 years** is refused.

### 2.2 Step 2: your details ★
Fill in the form. Each field is checked as you leave it, and pressing Next jumps to the first problem.

| Field | Try this | Expected |
| --- | --- | --- |
| Full name | `Nimal` | "Add your surname too, as on your NIC." |
| NIC | `12345` | "Use 9 digits + V/X, or the new 12-digit NIC." |
| NIC | `200012345678` | Accepted; date of birth fills in from the NIC |
| Date of birth | Under 17 | "You must be 17 or older…" |
| Date of birth | 17 years old | Guardian name and guardian mobile become required |
| Guardian mobile | Same as the learner's | "Use the guardian's own number, not yours." |
| Mobile | `12345` | "Enter a Sri Lankan mobile number…" |
| Mobile | `+94 77 555 0101` | Accepted and shown as `077 555 0101` |
| Consent box | Left unticked | "Please agree so the school can see your details." |

- [ ] With the permit starting point and age under 18, the date of birth is refused with a hint to go back.

### 2.3 Step 3: verify the mobile
1. Press **Send code** and enter `246810`.
   - [ ] The learner is signed in.
2. Enter a wrong code.
   - [ ] An error shows, and the code can be retried.

### 2.4 Step 4: pay the deposit ★
1. Check the step.
   - [ ] The deposit (30% by default) and the balance are shown.
   - [ ] The **Pay** button is in the step bar.
2. Pay.
   - [ ] The payment confirms and the learner lands in the student portal.
   - [ ] Reloading the page during payment does **not** send the learner back to the details step.
3. Leave without paying, then come back and enrol again in the same class.
   - [ ] The old unpaid checkout is replaced. There is no duplicate course.

### 2.5 Rules the enrolment must enforce
- [ ] **One open course per vehicle class per school.**
  - Enrolling again in the same class at the same school, after paying, shows "already enrolled" with an **Open my courses** link.
  - A different class at the same school is allowed.
  - The same class at a different school is allowed.
- [ ] **NIC already used** by another person: the NIC field is flagged.
- [ ] **No instructor for the class.** If a school has no instructor teaching that class, enrolment is refused with "This school has no instructor for that course yet."
- [ ] **Intake cap.** A school can take only a limited number of new learners a month (the "novice monthly cap", 45, set by the admin in §7.4).
  - The walk-in page shows "Intake this month: N of 45".
  - Once the cap is reached, new enrolments are refused.

---

## 3. Student portal (sign in as Dilini)

### 3.1 Home ★
- [ ] Greeting, next lesson, payment due, and **Your courses** all show.
- [ ] Each course links to its section of the journey page. An unpaid course shows **"Deposit not paid"** and links to Payments.
- [ ] Key dates shared by several courses are merged and labelled "All your courses".

### 3.2 Calendar
- [ ] Upcoming lessons, theory classes and exams show on the right days.
- [ ] Past lessons show as completed or no-show.

### 3.3 Book a lesson ★
1. Open **Book a lesson** and pick a day chip.
   - [ ] The available slots show for that day.
   - [ ] Unavailable slots are disabled and give the reason, for example the instructor is on leave, or it's outside working hours.
2. Book a slot.
   - [ ] It appears in the calendar, and on the instructor's day (§6.1).
3. Negative checks:
   - [ ] If the unpaid balance is over the school's limit (Rs 25,000 by default), booking is refused with a "pay first" message.
   - [ ] Cancelling a lesson less than **12 hours** before it starts is refused (the cancel cut-off).
   - [ ] Cancelling earlier than that works.

### 3.4 Progress
- [ ] The skill scores from completed lessons show per skill, out of 5.
- [ ] The lesson count and history match the lessons the instructor completed.

### 3.5 Payments ★
1. Check the page.
   - [ ] Every course shows paid, due and overdue amounts.
2. Press **Pay Rs X** and confirm.
   - [ ] The balance drops.
   - [ ] A receipt appears in the list.
   - [ ] The owner sees the payment (§5.5).

### 3.6 Licence journey ★
- [ ] Each course has its own card, with a stage tracker: medical → written → permit → training → trial → licensed.
- [ ] Key dates are worked out correctly:
  - medical valid for 6 months;
  - permit valid for 18 months;
  - earliest trial is 3 months after the permit, or the 18th birthday if that's later.
- [ ] After a failed written test or trial, a note shows:
  - the re-sit date (14 days later);
  - attempts left (3 allowed);
  - the DMT fee (Rs 100 for the written test, Rs 1,000 for the trial);
  - for a trial, the skills to practise.

### 3.7 Profile
1. Press **Edit**, change the town, and save.
   - [ ] The change persists after a reload.
2. Switch the language (සිංහල / தமிழ் / English).
   - [ ] The interface text changes.
3. Turn **SMS reminders** off and on.
   - [ ] The setting is saved.
4. Open **What each school can see**.
   - [ ] It lists each school and the fields shared with it.
5. Press **Download my data**.
   - [ ] A file downloads containing the student's data.
6. Open **Delete my account**.
   - [ ] It asks for confirmation.
   - [ ] Only confirm on a throw-away learner.

---

## 4. School: front desk procedures (sign in as Pradeep, the owner)

### 4.1 Owner home ★
- [ ] The figures show: today's lessons, money in this month, overdue, and new students.
- [ ] The shortcuts work: **Enrol walk-in**, **New lesson**, **Payments**, **Cash book**.

### 4.2 Enrol a walk-in ★
1. Go to **Enrol walk-in** and fill in the learner, package, starting point and deposit (the deposit can be 0).
   - [ ] The student appears in **Students** with an instructor assigned who teaches that class.
2. Negative checks:
   - [ ] The same person again in the same class shows "already enrolled".
   - [ ] For a class no instructor teaches, the refusal is "no instructor for that course".

### 4.3 Students list ★
- [ ] Search by name, phone and NIC.
- [ ] Filter by stage, instructor and balance.
- [ ] Opening a row shows the student file.

### 4.4 Student file
Open a student, then test each action:

| Action | Expected |
| --- | --- |
| **Edit details** | Saved, and shown after a reload |
| **Change package** | The fee and balance recalculate |
| **Change instructor** | Future lessons move to the new instructor |
| **Record medical** | Stage moves on; medical expiry = date + 6 months |
| **Record written test result**, Failed | Attempt logged; re-sit blocked for 14 days |
| **Record written test result**, Passed | Stage moves to permit |
| **Record trial result** | Pass → licensed; Fail → faults recorded and re-trial date shown |
| **Record a payment** (Payment at desk) | Balance drops; receipt listed; cash book entry added |
| **Send SMS** | Message appears in the dev outbox |
| **Refund** | Shown as a negative payment; balance goes up |
| **Cancel enrolment** (needs a Reason) | Course marked cancelled; future lessons removed |

Negative checks:
- [ ] A result recorded before the re-sit date is refused.
- [ ] A 4th attempt is refused (the limit is 3).

### 4.5 Calendar and appointments ★
1. Press **New appointment** and make each kind:
   - a lesson;
   - a **Theory class** with seats and a branch;
   - **Book exam** for a written test or trial, with a trial vehicle.
   - [ ] Each one appears on the calendar and on the instructor's week.
2. Open an event and try each action:
   - **Mark completed**;
   - **No-show**;
   - reschedule it (**New date** / **Start time**);
   - for an exam, set the **Result** to Passed or Failed.
   - [ ] Each change shows on the student's side.
3. Negative checks:
   - [ ] A lesson that clashes with the instructor's other lesson is refused.
   - [ ] A lesson that clashes with the vehicle is refused.
   - [ ] A lesson during the instructor's leave is refused.

### 4.6 Payments ★
1. Check the page.
   - [ ] The filters work: status, course, date range.
   - [ ] The totals match the rows.
2. Press **Remind N overdue**.
   - [ ] One SMS per overdue student appears in the outbox.
3. Press **Export**.
   - [ ] A CSV downloads, and it opens correctly in Excel.

### 4.7 Cash book
1. **Add bank account**.
2. **Record transaction**, once for each type:
   - Cash into a bank;
   - From a bank into cash;
   - Between different banks;
   - Money from outside.
   - [ ] Each account's balance is right after each transaction.
3. Check the rules:
   - [ ] A deposit needs a "from" account.
   - [ ] Moving more than an account holds is refused.
4. **Export ledger** works, and **Delete** removes a transaction.

### 4.8 Expenses and salaries
1. **Add expense** once in each category:
   - rent, utilities, stationery, fuel, maintenance, insurance, salary, bank charges, other.
   - Use each method too: cash, bank, card, cheque.
   - [ ] A fuel expense requires a vehicle.
2. Open the **Vehicles** tab.
   - [ ] Fuel and maintenance costs are grouped per vehicle.
3. Open **Salaries** and pick a month.
   - **Add to the payroll**, once with each pay type: basic + lessons, per lesson, monthly.
   - [ ] The pay is calculated from the completed lessons.
   - **Record as paid**, then undo it.
   - **Export salary sheet**.

### 4.9 Reports ★
1. Check each tab and period.
   - [ ] **Money**, **Students** and **Instructors** load for every period.
   - [ ] The charts have readable labels in light and dark mode.
   - [ ] The numbers agree with the Payments and Expenses pages.
2. Press **Export**.
   - [ ] A file downloads for the shown tab.

### 4.10 Instructors
1. **Add instructor** with classes taught, a vehicle and pay. Then **Edit** it.
   - [ ] A new student in a class they teach can be assigned to them.
   - [ ] They can sign in with their mobile.
2. **Remove** the instructor.
   - [ ] Their sign-in stops working.
   - [ ] They get no new students.
3. Before removing someone with active students, use **Change instructor** on each student's file (§4.4).
   - Removing doesn't move the students for you.

### 4.11 Vehicles
1. **Add vehicle** (class, number plate). Then **Edit** it.
2. Set it to **Maintenance**.
   - [ ] It can't be booked for lessons.
3. Press **Back in service**.
   - [ ] It can be booked again.

### 4.12 Packages
1. **Add package** (class, lessons, price). Then **Edit** it.
2. **Hide** it.
   - [ ] It disappears from the public profile.
   - [ ] Existing students on it are not affected.

### 4.13 Settings
1. **Edit public profile** (name, about, photos, contact).
   - [ ] The changes show on the public profile.
2. Change the **Booking rules** (cancel cut-off, deposit %, balance limit) and press **Save rules**.
   - [ ] The new values apply straight away (re-test §3.3).
   - [ ] **Set them back** to 12 hours / 30% / Rs 25,000.
3. Add a branch under **Branches**.
   - [ ] It is offered in appointments.
4. Under **Staff and roles**, use **Add staff** to add a **Front desk** person and an **Accountant**, and change roles with **Manage**.

### 4.14 Staff roles (sign in as each staff member you added)
Sign in as Nirosha Silva (front desk, `077 100 0003`) and as an Accountant you added in §4.13.

**Front desk:**
- [ ] Can enrol, take payments, book lessons and log fuel.
- [ ] Doesn't see **Expenses** or **Cash book** in the menu.
- [ ] Reports has no **Money** tab.
- [ ] Typing `/school/cashbook/` in the address bar doesn't show any balances.

**Accountant:**
- [ ] Sees Payments, Expenses, Cash book and the Reports **Money** tab, like the owner.

---

## 5. School: money cross-checks

After §3–§4, check these:

- [ ] A payment made by the student online appears in the owner's Payments and in the cash book.
- [ ] A desk payment appears in the student's Payments.
- [ ] A refund reduces "money in" in Reports for that period.
- [ ] A cancelled course's balance is no longer counted as overdue.
- [ ] Reports → Money: income − expenses = the profit shown.

---

## 6. Instructor (sign in as Chandani)

### 6.1 Today ★
- [ ] Today's lessons are listed in time order, each with the student and vehicle.
- [ ] Opening a lesson shows the student's skill history.

### 6.2 Lesson page
1. Press **Present**, then score each skill (1–5), add a note, and press **Complete lesson**.
   - [ ] The student's Progress page shows the new scores.
   - [ ] The owner's salary calculation counts the lesson.
2. On another lesson, press **No-show**.
   - [ ] It is marked on the owner's calendar.
3. Try to complete a lesson that hasn't started yet.
   - [ ] It is refused.

### 6.3 Week ★
- [ ] Every booking for the week shows, including theory classes and exams.

### 6.4 Availability
1. Change the weekly hours and press **Save weekly hours**.
   - [ ] Students can't book outside them.
2. **Request leave** for a future day.
   - [ ] Those slots disappear from student booking.
   - [ ] The owner sees the leave.

---

## 7. Platform admin (sign in with email and password)

### 7.1 Overview
1. Under **Applications to review**, **Approve** the school you registered in §1.5.
   - [ ] It appears in public search.
   - [ ] Its owner can sign in.
2. **Reject** another application.
   - [ ] It stays hidden.
3. Check **Demo requests**.
   - [ ] The §1.5 request is listed.

### 7.2 Schools
1. **Suspend** a school.
   - [ ] It disappears from search.
   - [ ] Its staff are blocked from the dashboard.
2. **Activate** it.
   - [ ] Everything is back.
3. Check the student counts.
   - [ ] They say "1 active student" or "N active students" correctly.

### 7.3 Plans
1. Change a plan price or limit, then **Save plans**.
   - Current values: Starter Rs 4,900, Growth Rs 10,900, Multi-branch Rs 19,900.
   - [ ] The new values show on `/for-schools/`.
2. Put the original values back.

### 7.4 Licence rules
1. Change a rule, for example the written re-sit wait from 14 to 7 days, then **Save rules**.
   - [ ] It applies at once to the student journey and to recording results.
2. Put it back. The current values are:
   - medical valid 6 months, permit valid 18 months;
   - 3 months from permit to trial;
   - minimum ages 17 / 18 / 21;
   - 3 attempts each;
   - re-sit wait 14 days;
   - DMT fees Rs 100 / Rs 1,000;
   - novice monthly cap 45;
   - heavy vehicles need a licence held 2 years.

### 7.5 Team
1. **Add admin**.
   - [ ] The new admin can sign in.
2. **Change my password**.
   - [ ] The old password stops working. Change it back afterwards.

---

## 8. Security and session checks

- [ ] Signed out, opening `/school/`, `/student/`, `/instructor/` or `/admin/` sends you to login.
- [ ] A student can't open `/school/` pages, and an instructor can't open `/admin/`.
- [ ] A Lanka Drive Academy owner can't see Hill Country students, even by changing an id in the URL.
- [ ] After **Sign out**, the back button doesn't show private data.
- [ ] Leave a session idle and come back.
  - [ ] It refreshes silently or asks you to sign in again; it doesn't show an error page.

---

## 9. Known items

- Hasitha Premaratne's **completed** motorcycle course at Hill Country is assigned to Shalini, who teaches cars only. This is old demo data from before the instructor-matching fix, and it was left as is. New enrolments can no longer end up like this.
- Hill Country's Motorcycle package is hidden, because the school has no motorcycle instructor. Add one, then un-hide the package.
- Kevin De Silva has two separate student records with different phones and NICs. They are two different people, so this is intended.
