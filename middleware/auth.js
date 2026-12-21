const { clearAuthCookie } = require("../config/cookies");
const jwt=require("jsonwebtoken");
const User=require("../models/User");
const School=require("../models/School");
const {FEATURES,PLAN_FEATURES,normalizeFeatureIds}=require("../config/subscriptionFeatures");
const { roleCanAccess } = require("../config/roles");
const featureForPath=path=>{
 if(String(path||"").split("?")[0]==="/staff")return null;
 const routes=[["/teacher/payslips","payroll"],["/staff/payslips","payroll"],["/admin/payroll","payroll"],["/teacher/leave","hr"],["/staff/leave","hr"],["/teacher/attendance","attendance"],["/admin/attendance","attendance"],["/teacher/timetable","timetable"],["/admin/timetable","timetable"],["/teacher/examinations","exams"],["/admin/examinations","exams"],["/admin/grading-scale","exams"],["/admin/finance","finance"],["/admin/communications","communications"],["/admin/senate","school-operations"],["/admin/operations/hostels","hostel"],["/admin/operations","school-operations"],["/operations/hostels","hostel"],["/operations","school-operations"],["/library","library"],["/admin/analytics","analytics"],["/admin/admissions","admissions"],["/admissions","admissions"],["/admin/library/digital","digital-library"],["/student/library","digital-library"],["/parent/library","digital-library"],["/admin/library","library"],["/admin/transport","transport"],["/transport","transport"],["/admin/hr","hr"],["/staff","hr"],["/communications","communications"],["/hostel","hostel"],["/admin/students","students"],["/students","students"],["/admin/classes","classes"],["/admin/subjects","classes"],["/admin/teachers","teachers"],["/teacher","teachers"],["/attendance","attendance"],["/timetable","timetable"],["/examinations","exams"],["/results","exams"],["/finance","finance"],["/fees","finance"],["/student","portals"],["/parent","portals"]];
 const hit=routes.find(([prefix])=>path===prefix||path.startsWith(prefix+"/"));return hit?hit[1]:null;
};
const loginPathForRequest=(req)=>{const path=String(req.path||"");if(path==="/student-portal"||path.startsWith("/student/")||path==="/student")return "/login?portal=student";if(path==="/parent-portal"||path.startsWith("/parent/")||path==="/parent")return "/login?portal=parent";if(path==="/staff"||path.startsWith("/staff/")||path.startsWith("/teacher/"))return "/login?portal=staff";if(path==="/admin"||path.startsWith("/admin/"))return "/login?portal=admin";return "/login";};
const protect=async(req,res,next)=>{try{
 const loginPath=loginPathForRequest(req);const token=req.cookies.ed_token;if(!token)return res.redirect(loginPath);const decoded=jwt.verify(token,process.env.JWT_SECRET),id=decoded.userId||decoded.id||decoded._id;if(!id){clearAuthCookie(res);return res.redirect(loginPath);}
 const user=await User.findById(id).select("-password");if(!user){clearAuthCookie(res);return res.redirect(loginPath);}if(decoded.school&&String(decoded.school)!==String(user.school)){clearAuthCookie(res);return res.status(403).send("This session does not belong to the account's school.");}if(!user.isActive){clearAuthCookie(res);return res.status(403).send("Your account has been deactivated.");}
 if(req.school&&String(req.school._id)!==String(user.school)){clearAuthCookie(res);return res.status(403).send("This account belongs to a different school. Sign in through your own school's address.");}
 if(!req.school&&process.env.NODE_ENV==="production"){
  const schoolAddress=await School.findById(user.school).select("subdomain slug");
  const schoolSubdomain=schoolAddress?.subdomain||schoolAddress?.slug;
  if(schoolSubdomain){const baseDomain=String(process.env.APP_BASE_DOMAIN||"eduvera.com").replace(/^https?:\/\//,"").replace(/\/$/,"");clearAuthCookie(res);return res.redirect(302,"https://"+schoolSubdomain+"."+baseDomain+(req.originalUrl||"/"));}
 }
 req.user=user;req.auth=decoded;
 // Keep billing available to school administrators so suspended schools can resolve account or payment issues.
 const billing=req.path.startsWith("/admin/subscription")||req.path==="/billing/paystack/callback";
 if(!billing){const school=await School.findById(user.school).select("subscription status");if(!school)return res.status(404).send("School account not found.");
 if(school.status==="suspended")return res.status(403).send("This school account is suspended. Contact Eduvera support for assistance.");
 const sub=school.subscription||{},active=sub.status==="active"&&sub.periodEnd&&new Date(sub.periodEnd)>new Date();
 if(!active){if(sub.status==="active"&&sub.periodEnd&&new Date(sub.periodEnd)<=new Date()){school.subscription.status="expired";await school.save();}if(user.role==="school_admin"||user.role==="school_super_admin")return res.redirect("/admin/subscription");return res.status(403).send("Your school subscription is not active. Contact a school administrator.");}
 const required=featureForPath(String(req.originalUrl||req.path).split("?")[0]);if(required){const enabled=sub.plan==="custom"?normalizeFeatureIds(sub.featureIds):(PLAN_FEATURES[sub.plan]||[]);if(!enabled.includes(required)){
 const feature=FEATURES.find(item=>item.id===required);
 const featureName=feature?.name||"This module";
 if(user.role==="school_admin"||user.role==="school_super_admin")return res.redirect("/admin/subscription?locked="+encodeURIComponent(required));
 return res.status(403).send("Your school has not subscribed to "+featureName+". Please contact your school administrator to request access.");
}}
 }
 return next();
 }catch(e){console.error("AUTH_ERROR:",e?.name || "Error");clearAuthCookie(res);return res.redirect("/login");}};
const requireRole=(...roles)=>(req,res,next)=>{if(!req.user)return res.redirect(loginPathForRequest(req));const requestPath=String(req.originalUrl||req.path||"").split("?")[0];if(!roleCanAccess(req.user.role,roles,requestPath))return res.status(403).send("Access denied.");next();};
module.exports={protect,requireRole};
