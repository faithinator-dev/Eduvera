const express=require("express");
const crypto=require("crypto");
const mongoose=require("mongoose");
const School=require("../models/School");
const SubscriptionPayment=require("../models/SubscriptionPayment");
const SubscriptionRequest=require("../models/SubscriptionRequest");
const {protect,requireRole}=require("../middleware/auth");
const {FEATURES,PLAN_FEATURES,normalizeFeatureIds,calculateCustomMonthlyNgn,allocateNgn}=require("../config/subscriptionFeatures");
const router=express.Router();
const PLAN_DETAILS={starter:{name:"Starter",description:"Essential school administration for smaller schools."},growth:{name:"Growth",description:"More operational tools for growing schools."},professional:{name:"Professional",description:"The complete Eduvera feature suite."},custom:{name:"Custom",description:"Choose only the modules your school needs."}};
const clean=(v,max=160)=>String(v??"").trim().slice(0,max);
const DEFAULT_PRICES_NGN={starter:{monthly:10000,annual:120000},growth:{monthly:25000,annual:300000},professional:{monthly:50000,annual:600000}};\nconst price=(plan,period)=>{const key="EDUVERA_PLAN_"+plan.toUpperCase()+"_"+period.toUpperCase()+"_NGN",raw=process.env[key],n=raw===undefined||String(raw).trim()===""?DEFAULT_PRICES_NGN[plan]?.[period]:Number(raw);return Number.isFinite(n)&&n>0?Math.round(n*100):null;};
const money=n=>"₦"+Number(n||0).toLocaleString("en-NG");
const planFeatures=p=>PLAN_FEATURES[p]||[];
const selectedFor=(p,ids)=>p==="custom"?normalizeFeatureIds(ids):planFeatures(p);
const amountFor=(p,period,ids)=>p==="custom"?(calculateCustomMonthlyNgn(ids)*100*(period==="annual"?12:1)||null):price(p,period);
const allocations=(p,period,amount,ids)=>allocateNgn(Math.round(amount/100),selectedFor(p,ids)).map(x=>({featureId:x.featureId,featureName:x.featureName,amount:x.amountNgn*100}));
const addPeriod=(from,period)=>{const d=new Date(from);if(period==="annual")d.setFullYear(d.getFullYear()+1);else d.setMonth(d.getMonth()+1);return d;};
const paystack=async(endpoint,body,method="POST")=>{if(!process.env.PAYSTACK_SECRET_KEY)throw new Error("Paystack is not configured. Add PAYSTACK_SECRET_KEY to the server environment.");const r=await fetch("https://api.paystack.co"+endpoint,{method,headers:{Authorization:"Bearer "+process.env.PAYSTACK_SECRET_KEY,"Content-Type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body||{})})});const j=await r.json();if(!r.ok||!j.status)throw new Error(j.message||"Payment provider request failed.");return j.data;};
const loadSchool=async(req,res,next)=>{try{req.school=await School.findById(req.user.school);if(!req.school)return res.status(404).send("School account not found.");next();}catch(e){console.error(e);res.status(500).send("Unable to load subscription details.");}};
async function activate(data){
 const reference=clean(data.reference,120);if(!reference||data.status!=="success"||data.currency!=="NGN")return{applied:false,reason:"Payment is not successful."};
 if(await SubscriptionPayment.findOne({reference}))return{applied:false,duplicate:true};
 const m=data.metadata||{},schoolId=clean(m.schoolId,64),plan=clean(m.plan,30),period=clean(m.interval,20),rawIds=Array.isArray(m.featureIds)?m.featureIds:(m.featureIds==null?[]:[m.featureIds]),ids=selectedFor(plan,rawIds);
 if(!mongoose.isValidObjectId(schoolId)||!["starter","growth","professional","custom"].includes(plan)||!["monthly","annual"].includes(period))return{applied:false,reason:"Payment metadata is invalid."};
 if(plan==="custom"&&(!ids.length||ids.length!==rawIds.length))return{applied:false,reason:"Custom plan features are invalid."};
 const expected=amountFor(plan,period,ids);if(!expected||Number(data.amount)!==expected)return{applied:false,reason:"Payment amount does not match the selected plan."};
 const school=await School.findById(schoolId);if(!school)return{applied:false,reason:"School account was not found."};
 const now=new Date(),oldEnd=school.subscription?.status==="active"&&school.subscription.periodEnd&&new Date(school.subscription.periodEnd)>now?new Date(school.subscription.periodEnd):now,end=addPeriod(oldEnd,period),split=allocations(plan,period,Number(data.amount),ids);
 try{await SubscriptionPayment.create({school:school._id,reference,provider:"paystack",plan,billingInterval:period,amount:Number(data.amount),currency:"NGN",status:"success",paidAt:data.paid_at?new Date(data.paid_at):now,channel:clean(data.channel,40),gatewayTransactionId:String(data.id||""),selectedFeatures:ids,featureAllocations:split});}
 catch(e){if(e.code===11000)return{applied:false,duplicate:true};throw e;}
 school.subscription={...(school.subscription?.toObject?school.subscription.toObject():school.subscription||{}),plan,status:"active",billingInterval:period,periodStart:now,periodEnd:end,lastPaymentAt:now,lastPaymentReference:reference,cancelAtPeriodEnd:false,featureIds:ids,featureAllocations:split,customMonthlyPriceNgn:plan==="custom"?calculateCustomMonthlyNgn(ids):null};
 await school.save();return{applied:true};
}
router.get("/admin/subscription",protect,requireRole("school_admin"),loadSchool,async(req,res)=>{try{
 const [payments,requests]=await Promise.all([SubscriptionPayment.find({school:req.school._id}).sort({createdAt:-1}).limit(20).lean(),SubscriptionRequest.find({school:req.school._id}).sort({createdAt:-1}).limit(5).lean()]);
 const plans=Object.entries(PLAN_DETAILS).map(([key,v])=>({key,...v,featureIds:planFeatures(key),monthlyKobo:key==="custom"?null:price(key,"monthly"),annualKobo:key==="custom"?null:price(key,"annual"),monthlyLabel:key==="custom"?"Calculated from modules":price(key,"monthly")?money(price(key,"monthly")/100):"Not configured",annualLabel:key==="custom"?"12 × monthly total":price(key,"annual")?money(price(key,"annual")/100):"Not configured",available:key==="custom"||Boolean(price(key,"monthly")&&price(key,"annual"))}));
 const activeFeatureIds=req.school.subscription?.plan==="custom"?normalizeFeatureIds(req.school.subscription.featureIds):planFeatures(req.school.subscription?.plan);
 res.render("admin/subscription/index",{title:"Subscription & Billing — Eduvera",user:req.user,school:req.school,plans,features:FEATURES,activeFeatureIds,payments,requests,notice:clean(req.query.notice,180),error:clean(req.query.error,240),queryLocked:Boolean(req.query.locked),paystackReady:Boolean(process.env.PAYSTACK_SECRET_KEY)});
 }catch(e){console.error(e);res.status(500).send("Unable to load subscription and billing.");}});
router.post("/admin/subscription/checkout",protect,requireRole("school_admin"),loadSchool,async(req,res)=>{try{
 const plan=clean(req.body.plan,30),period=clean(req.body.interval,20),rawIds=Array.isArray(req.body.featureIds)?req.body.featureIds:(req.body.featureIds==null?[]:[req.body.featureIds]),ids=selectedFor(plan,rawIds);
 if(!["starter","growth","professional","custom"].includes(plan)||!["monthly","annual"].includes(period))return res.redirect("/admin/subscription?error=Choose%20a%20valid%20plan%20and%20billing%20period.");
 if(plan==="custom"&&(!ids.length||ids.length!==rawIds.length))return res.redirect("/admin/subscription?error=Select%20at%20least%20one%20valid%20module.");
 const amount=amountFor(plan,period,ids);if(!amount)return res.redirect("/admin/subscription?error=This%20plan%20price%20has%20not%20been%20configured.");
 if(!process.env.PAYSTACK_SECRET_KEY)return res.redirect("/admin/subscription?error=Online%20payments%20are%20not%20configured.");
 const reference="EDV-"+req.school._id+"-"+crypto.randomBytes(12).toString("hex"),base=clean(process.env.APP_URL||req.protocol+"://"+req.get("host"),240).replace(/\/$/,"");
 const data=await paystack("/transaction/initialize",{email:req.user.email,amount,currency:"NGN",reference,callback_url:base+"/billing/paystack/callback",metadata:{schoolId:req.school._id.toString(),plan,interval:period,featureIds:ids,custom_fields:[{display_name:"School",variable_name:"school_name",value:req.school.name}]}});
 res.redirect(data.authorization_url);
 }catch(e){console.error(e);res.redirect("/admin/subscription?error="+encodeURIComponent(e.message||"Unable to start payment."));}});
router.post("/admin/subscription/custom-request",protect,requireRole("school_admin"),loadSchool,async(req,res)=>{try{
 const contactName=clean(req.body.contactName,120),contactEmail=clean(req.body.contactEmail,160).toLowerCase(),phone=clean(req.body.phone,40),studentCount=req.body.studentCount===""?null:Number(req.body.studentCount),requirements=clean(req.body.requirements,2000);
 if(!contactName||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)||(studentCount!==null&&(!Number.isInteger(studentCount)||studentCount<0||studentCount>100000)))return res.redirect("/admin/subscription?error=Enter%20valid%20contact%20details.");
 await SubscriptionRequest.create({school:req.school._id,requestedBy:req.user._id,contactName,contactEmail,phone,studentCount,requirements});res.redirect("/admin/subscription?notice=Your%20custom%20plan%20request%20has%20been%20recorded.");
 }catch(e){console.error(e);res.redirect("/admin/subscription?error=Unable%20to%20record%20your%20request.");}});
router.get("/billing/paystack/callback",protect,requireRole("school_admin"),async(req,res)=>{try{
 const ref=clean(req.query.reference||req.query.trxref,120);if(!ref)return res.redirect("/admin/subscription?error=Payment%20reference%20missing.");
 const data=await paystack("/transaction/verify/"+encodeURIComponent(ref),null,"GET");if(data.status!=="success"||data.currency!=="NGN")return res.redirect("/admin/subscription?error=Payment%20could%20not%20be%20verified.");
 if(String(data.metadata?.schoolId||"")!==String(req.user.school))return res.status(403).send("This payment does not belong to your school.");
 const result=await activate(data);if(!result.applied&&!result.duplicate)return res.redirect("/admin/subscription?error="+encodeURIComponent(result.reason||"Payment could not be applied."));
 res.redirect("/admin/dashboard?subscription=active");
 }catch(e){console.error(e);res.redirect("/admin/subscription?error="+encodeURIComponent(e.message||"Payment verification failed."));}});
router.post("/billing/paystack/webhook",async(req,res)=>{try{const sig=req.get("x-paystack-signature");if(!sig||!req.rawBody||!process.env.PAYSTACK_SECRET_KEY)return res.sendStatus(400);const expected=crypto.createHmac("sha512",process.env.PAYSTACK_SECRET_KEY).update(req.rawBody).digest("hex"),a=Buffer.from(sig,"hex"),b=Buffer.from(expected,"hex");if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.sendStatus(401);if(req.body?.event==="charge.success")await activate(req.body.data||{});res.sendStatus(200);}catch(e){console.error(e);res.sendStatus(500);}});
module.exports=router;