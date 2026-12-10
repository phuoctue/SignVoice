import LearningReviewLayout from "../../../lib/i18n/learning-review-layout";
import HomePage from "./home-page";

/** The Home learning cards load the learningReview catalog; the shell-only copy stays in the app layout. */
export default function AppHomePage() {
  return <LearningReviewLayout><HomePage /></LearningReviewLayout>;
}
