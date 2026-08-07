// Task #57's in-app booking reminder — a single, most-imminent-session
// banner. Deliberately not a list: the point is to catch the eye for the
// one thing starting soonest, not repeat the schedule already shown below it.
export function ReminderBanner({ message }: { message: string }) {
  return (
    <div className="note" style={{ borderLeftColor: "var(--warn)", background: "var(--warn-wash)", marginBottom: "var(--s4)" }}>
      <h4>&#9200; {message}</h4>
    </div>
  );
}
